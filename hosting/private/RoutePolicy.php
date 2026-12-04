<?php
declare(strict_types=1);
namespace MulderNav;

/** Geometry and eligibility checks mirrored by the shared browser policy. */
final class RoutePolicy {
    private static ?array $data=null;
    public static function data(): array {return self::$data??=json_decode(file_get_contents(__DIR__.'/routing-restrictions.json'),true,512,JSON_THROW_ON_ERROR);}
    public static function active(string $type,int $clock): array {return filtered(self::data()['restrictions'],fn($r)=>in_array($type,$r['types'],true)&&strtotime($r['start'])*1000<=$clock&&(empty($r['end'])||strtotime($r['end'])*1000>$clock));}
    public static function settings(array $p,string $type): array {$r=['type'=>$type,'adr'=>!empty($p['adr'])];foreach(['height','width','length','mass','axle'] as $key)$r[$key]=is_numeric($p[$key]??null)?(float)$p[$key]:0;return $r;}
    public static function meters(array $a,array $b): float {return hypot(($b[0]-$a[0])*cos(deg2rad(($a[1]+$b[1])/2)),$b[1]-$a[1])*111195;}
    public static function box(array $p,float $radius=85): array {$dy=$radius/111195;$dx=$dy/max(.05,cos(deg2rad($p[1])));return [[$p[0]-$dx,$p[1]-$dy],[$p[0]+$dx,$p[1]-$dy],[$p[0]+$dx,$p[1]+$dy],[$p[0]-$dx,$p[1]+$dy],[$p[0]-$dx,$p[1]-$dy]];}
    private static function inside(array $p,array $ring): bool {$hit=false;$j=count($ring)-1;foreach($ring as $i=>$a){$b=$ring[$j];if(($a[1]>$p[1])!==($b[1]>$p[1])&&$p[0]<($b[0]-$a[0])*($p[1]-$a[1])/($b[1]-$a[1])+$a[0])$hit=!$hit;$j=$i;}return $hit;}
    private static function intersects(array $a,array $b,array $c,array $d): bool {
        $cross=fn($p,$q,$r)=>($q[0]-$p[0])*($r[1]-$p[1])-($q[1]-$p[1])*($r[0]-$p[0]);$overlap=fn($p,$q,$r)=>min($p[0],$q[0])-1e-12<=$r[0]&&$r[0]<=max($p[0],$q[0])+1e-12&&min($p[1],$q[1])-1e-12<=$r[1]&&$r[1]<=max($p[1],$q[1])+1e-12;
        $x=$cross($a,$b,$c);$y=$cross($a,$b,$d);$u=$cross($c,$d,$a);$v=$cross($c,$d,$b);
        return $x*$y<0&&$u*$v<0||abs($x)<1e-12&&$overlap($a,$b,$c)||abs($y)<1e-12&&$overlap($a,$b,$d)||abs($u)<1e-12&&$overlap($c,$d,$a)||abs($v)<1e-12&&$overlap($c,$d,$b);
    }
    public static function crosses(array $points,array $ring): bool {
        if(count($points)<2||count($ring)<4)return false;$minX=min(array_column($ring,0));$maxX=max(array_column($ring,0));$minY=min(array_column($ring,1));$maxY=max(array_column($ring,1));
        for($i=1;$i<count($points);$i++){$a=$points[$i-1];$b=$points[$i];if(max($a[0],$b[0])<$minX||min($a[0],$b[0])>$maxX||max($a[1],$b[1])<$minY||min($a[1],$b[1])>$maxY)continue;if(self::inside($a,$ring)||self::inside($b,$ring))return true;for($j=1;$j<count($ring);$j++)if(self::intersects($a,$b,$ring[$j-1],$ring[$j]))return true;}return false;
    }
    private static function yes(mixed $v): bool {return $v===true||$v===1||$v==='true';}
    public static function has(array $route,string $key): bool {
        $flag=['ferry'=>'has_ferry','toll'=>'has_toll','motorway'=>'has_highway'][$key];if(self::yes($route['restrictions'][$key]??false)||self::yes($route['summary'][$flag]??false))return true;
        foreach($route['legs']??[] as $leg){if(self::yes($leg['restrictions'][$key]??false)||self::yes($leg['summary'][$flag]??false))return true;foreach($leg['steps']??[] as $s){if(self::yes($s['restrictions'][$key]??false)||$key==='ferry'&&(($s['mode']??'')==='ferry'||self::yes($s['ferry']??false)||stripos($s['maneuver']['type']??'','ferry')!==false))return true;foreach($s['intersections']??[] as $i)if(in_array($key,$i['classes']??[],true))return true;}}return false;
    }
    public static function inspect(array $route,string $type,array $avoid,int $clock): array {
        $coords=$route['geometry']['coordinates']??null;if(($route['geometry']['type']??'')!=='LineString'||!is_array($coords)||count($coords)<2||count(array_filter($coords,__NAMESPACE__.'\\coordinate'))!==count($coords))return [['id'=>'geometry','name'=>'Ongeldige routegeometrie']];$violations=[];
        foreach($avoid as $key)if(self::has($route,$key))$violations[]=['id'=>$key,'name'=>['ferry'=>'Veerpont','toll'=>'Tolweg','motorway'=>'Snelweg'][$key]];
        foreach(self::active($type,$clock) as $rule)if(self::crosses($coords,$rule['polygon']))$violations[]=array_intersect_key($rule,array_flip(['id','name','source','sourceUrl']));return $violations;
    }
    public static function pointAt(array $points,float $fraction): ?array {
        if(!$points)return null;$lengths=[];for($i=1;$i<count($points);$i++)$lengths[]=self::meters($points[$i-1],$points[$i]);$remaining=array_sum($lengths)*max(0,min(1,$fraction));foreach($lengths as $i=>$length){if($remaining<=$length){$t=$remaining/($length?:1);return [$points[$i][0]+($points[$i+1][0]-$points[$i][0])*$t,$points[$i][1]+($points[$i+1][1]-$points[$i][1])*$t];}$remaining-=$length;}return end($points);
    }
    private static function near(array $p,array $points): bool {$k=cos(deg2rad($p[1]));for($i=1;$i<count($points);$i++){$a=$points[$i-1];$b=$points[$i];$x=($b[0]-$a[0])*$k;$y=$b[1]-$a[1];$t=max(0,min(1,(($p[0]-$a[0])*$k*$x+($p[1]-$a[1])*$y)/(($x*$x+$y*$y)?:1)));if(hypot(($p[0]-$a[0])*$k-$t*$x,$p[1]-$a[1]-$t*$y)*111195<150)return true;}return false;}
    public static function same(array $a,array $b): bool {$pa=$a['geometry']['coordinates'];$pb=$b['geometry']['coordinates'];$matched=0;for($i=1;$i<=12;$i++)if(self::near(self::pointAt($pa,$i/13),$pb)&&self::near(self::pointAt($pb,$i/13),$pa))$matched++;return $matched>=11&&abs($a['distance']-$b['distance'])<max(500,min($a['distance'],$b['distance'])*.06);}
}
