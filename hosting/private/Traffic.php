<?php
declare(strict_types=1);
namespace MulderNav;

final class Traffic {
    public function __construct(private Http $http,private Cache $cache,private int $clock) {}
    private static function nodes(\DOMNode $root,string $name): \DOMNodeList { $doc=$root instanceof \DOMDocument?$root:$root->ownerDocument;return (new \DOMXPath($doc))->query('.//*[local-name()="'.$name.'"]',$root); }
    private static function first(\DOMNode $root,string $name): string {return self::nodes($root,$name)->item(0)?->textContent??'';}
    private static function stamp(string $value): ?int {if(!$value)return null;try{return (int)floor((new \DateTimeImmutable($value))->format('U.u')*1000);}catch(\Throwable){return null;}}
    private static function geometry(\DOMNode $record): ?array {
        foreach(self::nodes($record,'gmlLineString') as $line){$tokens=preg_split('/\s+/',trim(self::first($line,'posList')));if(count($tokens)<4||count($tokens)%2)continue;$points=[];
            for($i=0;$i<count($tokens);$i+=2){if(!is_numeric($tokens[$i])||!is_numeric($tokens[$i+1]))return null;$p=[(float)$tokens[$i+1],(float)$tokens[$i]];if(!coordinate($p))return null;$points[]=$p;}
            $stride=max(1,(int)ceil(count($points)/240));$coords=[];foreach($points as $i=>$p)if($i%$stride===0)$coords[]=$p;if(end($coords)!==end($points))$coords[]=end($points);return ['type'=>'LineString','coordinates'=>$coords];}
        $lat=self::first($record,'latitude');$lon=self::first($record,'longitude');if($lat!==''&&$lon!==''&&is_numeric($lat)&&is_numeric($lon)&&coordinate([(float)$lon,(float)$lat]))return ['type'=>'Point','coordinates'=>[(float)$lon,(float)$lat]];return null;
    }
    public static function parse(string $xml,int $clock): array {
        if(strlen($xml)>12*1024*1024||preg_match('/<!DOCTYPE|<!ENTITY/i',$xml))throw new \RuntimeException('Ongeldig verkeersbestand.');
        $doc=new \DOMDocument();$previous=libxml_use_internal_errors(true);try{$ok=$doc->loadXML($xml,LIBXML_NONET|LIBXML_COMPACT);}finally{libxml_clear_errors();libxml_use_internal_errors($previous);}if(!$ok)throw new \RuntimeException('Ongeldig verkeersbestand.');
        $published=self::stamp(self::first($doc,'publicationTime'));if(!$published||$published>$clock+300000)throw new \RuntimeException('Geen geldige publicatietijd in verkeersbestand.');$items=[];$seen=[];$count=0;
        foreach(self::nodes($doc,'situationRecord') as $record){if($count++>=6000)break;$id=$record->getAttribute('id');$type=$record->getAttributeNS('http://www.w3.org/2001/XMLSchema-instance','type');$type=substr($type,strrpos(':'.$type,':'));if(!$id||isset($seen[$id]))continue;$seen[$id]=true;
            $start=self::stamp(self::first($record,'overallStartTime'));$end=self::stamp(self::first($record,'overallEndTime'));if(self::first($record,'validityStatus')==='suspended'||$start&&$start>$clock||$end&&$end<=$clock)continue;
            $periods=self::nodes($record,'validPeriod');$complete=true;$active=false;foreach($periods as $period){$a=self::first($period,'startOfPeriod');$b=self::first($period,'endOfPeriod');if(!$a||!$b)$complete=false;if((self::stamp($a)??0)<=$clock&&(self::stamp($b)??0)>$clock)$active=true;}if($periods->length&&$complete&&!$active)continue;
            $geometry=self::geometry($record);if(!$geometry)continue;$management=self::first($record,'roadOrCarriagewayOrLaneManagementType');
            $kind=match($type){'AbnormalTraffic'=>'traffic','Accident'=>'accident','RoadOrCarriagewayOrLaneManagement'=>in_array($management,['roadClosed','carriagewayClosures','roadBlocked'],true)?'closure':'roadworks','VehicleObstruction','GeneralObstruction'=>'hazard',default=>null};if(!$kind)continue;$comments=[];
            foreach(self::nodes($record,'generalPublicComment') as $comment)foreach(self::nodes($comment,'value') as $value){$language=$value instanceof \DOMElement?$value->getAttribute('lang'):'';if(!$language||$language==='nl')if(trim($value->textContent)!=='')$comments[]=$value->textContent;}
            $points=$geometry['type']==='Point'?[$geometry['coordinates']]:$geometry['coordinates'];$items[]=['id'=>'ndw:'.$id,'type'=>$kind,'source'=>'NDW','title'=>['traffic'=>'File','accident'=>'Ongeval','closure'=>'Weg afgesloten','roadworks'=>'Werkzaamheden','hazard'=>'Hinder op de weg'][$kind],'note'=>txt(implode(' · ',$comments),800),'geometry'=>$geometry,'coords'=>$points[(int)floor(count($points)/2)],'updatedAt'=>self::stamp(self::first($record,'situationRecordVersionTime'))??$published,'start'=>$start,'end'=>$end,'queueMeters'=>max(0,(float)self::first($record,'queueLength')),'delaySeconds'=>max(0,min(7200,(float)self::first($record,'delayTimeValue')))];
        }
        return ['source'=>'NDW','sourceUrl'=>'https://opendata.ndw.nu/','publishedAt'=>$published,'fetchedAt'=>$clock,'stale'=>$clock-$published>600000,'items'=>$items];
    }
    public function snapshot(int $seconds=14): array {
        $cached=$this->cache->get('ndw-traffic');$value=$cached['value']??null;if($value&&$this->clock-($value['fetchedAt']??0)<60000)return array_replace($value,['stale'=>$this->clock-$value['publishedAt']>600000]);$retry=$this->cache->get('ndw-retry');
        if(!$retry||$this->clock-$retry['at']>=30000)try{
            $response=$this->http->request('https://opendata.ndw.nu/actueel_beeld.xml.gz',seconds:max(1,min(14,$seconds)),limit:2*1024*1024);if($response['status']!==200)throw new \RuntimeException('NDW tijdelijk niet bereikbaar.');$xml=$response['body'];if(str_starts_with($xml,"\x1f\x8b")){$xml=gzdecode($xml,12*1024*1024);if($xml===false)throw new \RuntimeException('Ongeldig verkeersbestand.');}
            $data=self::parse($xml,$this->clock);$this->cache->put('ndw-traffic',$data,$this->clock);return $data;
        }catch(\Throwable){$this->cache->put('ndw-retry',true,$this->clock);}
        return array_replace($value??['source'=>'NDW','publishedAt'=>null,'items'=>[]],['stale'=>true,'error'=>'Actuele verkeersgegevens tijdelijk niet bereikbaar.']);
    }
    public static function route(array $route,?array $feed): array {
        if(!$feed||!empty($feed['stale']))return ['available'=>false,'delaySeconds'=>0,'incidents'=>[],'publishedAt'=>$feed['publishedAt']??null];$coords=$route['geometry']['coordinates']??[];$incidents=[];
        foreach($feed['items'] as $item){if($item['type']!=='traffic'||$item['geometry']['type']!=='LineString'||!$item['delaySeconds']||count($coords)<2)continue;$line=$item['geometry']['coordinates'];$matched=0;$samples=0;$routeIndex=PHP_INT_MAX;$stride=max(1,(int)floor(count($line)/10));
            for($n=0;$n<count($line)-1;$n+=$stride){$point=$line[$n];$next=$line[$n+1];$k=cos(deg2rad($point[1]));$samples++;
                for($j=1;$j<count($coords);$j++){$a=$coords[$j-1];$b=$coords[$j];$x=($b[0]-$a[0])*$k;$y=$b[1]-$a[1];$px=($point[0]-$a[0])*$k;$py=$point[1]-$a[1];$t=max(0,min(1,($px*$x+$py*$y)/(($x*$x+$y*$y)?:1)));$near=hypot($px-$t*$x,$py-$t*$y)*111000;$dx=($next[0]-$point[0])*$k;$dy=$next[1]-$point[1];$alignment=($x*$dx+$y*$dy)/((hypot($x,$y)*hypot($dx,$dy))?:1);if($near<45&&$alignment>.5){$matched++;$routeIndex=min($routeIndex,$j);break;}}
            }
            $startsInside=false;if($matched&&$samples&&$matched/$samples<.5){$p=$coords[0];$q=$coords[1];$k=cos(deg2rad($p[1]));$rx=($q[0]-$p[0])*$k;$ry=$q[1]-$p[1];for($j=1;$j<count($line);$j++){$a=$line[$j-1];$b=$line[$j];$x=($b[0]-$a[0])*$k;$y=$b[1]-$a[1];$px=($p[0]-$a[0])*$k;$py=$p[1]-$a[1];$t=max(0,min(1,($px*$x+$py*$y)/(($x*$x+$y*$y)?:1)));if(hypot($px-$t*$x,$py-$t*$y)*111000<15&&($x*$rx+$y*$ry)/((hypot($x,$y)*hypot($rx,$ry))?:1)>.8){$startsInside=true;break;}}}
            if($samples&&($matched/$samples>=.5||$startsInside))$incidents[]=['id'=>$item['id'],'type'=>$item['type'],'delaySeconds'=>(int)round($item['delaySeconds']*$matched/$samples),'queueMeters'=>$item['queueMeters'],'coords'=>$coords[$routeIndex]];
        }
        return ['available'=>true,'publishedAt'=>$feed['publishedAt'],'delaySeconds'=>min(10800,array_sum(array_column($incidents,'delaySeconds'))),'incidents'=>$incidents,'estimated'=>true];
    }
}
