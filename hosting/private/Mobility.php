<?php
declare(strict_types=1);
namespace MulderNav;

/** Account and business API with the same data contract as the test server. */
final class Mobility {
    private array $m;
    public function __construct(private array &$state, private array $config, private Cache $cache, private Http $http, private int $clock) { $this->m=&$state['mobility']; }
    private function user(?array $u): array { if (!$u || !find($this->state['users'],fn($x)=>$x['id']===$u['id'])) fail(401,'Log in om dit met je account te gebruiken.');return $u; }
    private function admin(?array $u): void { $this->user($u);if (($u['role']??'')!=='admin') fail(403,'Alleen de beheerder kan dit wijzigen.'); }
    public function allows(?array $u,string $feature,string $category='all'): bool {
        if (!$u) return false;if (($u['role']??'')==='admin') return true;
        return find($this->m['grants'],fn($g)=>$g['userId']===$u['id']&&empty($g['revoked'])&&$g['expires']>$this->clock&&in_array($feature,$g['features'],true)&&($g['category']==='all'||$category==='all'||$g['category']===$category))!==null;
    }
    public function entitlements(?array $u): array {
        $u=$this->user($u);$grants=filtered($this->m['grants'],fn($g)=>$g['userId']===$u['id']&&empty($g['revoked'])&&$g['expires']>$this->clock);
        $features=($u['role']??'')==='admin'?FEATURES:array_values(array_unique(array_merge([], ...array_column($grants,'features'))));
        $expires=isset($u['visionStarted'])?$u['visionStarted']+7*DAY:0;
        if($expires>$this->clock&&!in_array('vision',$features,true))$features[]='vision';
        return ['features'=>$features,'grants'=>$grants,'admin'=>($u['role']??'')==='admin','vision'=>['active'=>in_array('vision',$features,true),'used'=>!empty($u['visionStarted']),'expires'=>$expires,'days'=>7],'currency'=>'EUR','checkoutAvailable'=>false];
    }
    private function configuredFeature(array $u,string $feature,?string $companyId=null): void {
        $paid=find($this->m['catalog']['products'],fn($p)=>$p['enabled']&&($p['priceCents']??0)>0&&in_array($feature,$p['features'],true));
        if(!$paid||$this->allows($u,$feature))return;
        $company=$companyId?find($this->m['companies'],fn($c)=>$c['id']===$companyId):null;
        $owner=$company?find($this->state['users'],fn($x)=>$x['id']===$company['ownerId']):null;
        if($owner&&$this->allows($owner,$feature))return;
        fail(403,'Voor deze functie is actieve toegang nodig. Neem contact op met je beheerder.');
    }
    private function member(array $u,?string $companyId,bool $manage=false): array {
        $m=find($this->m['members'],fn($m)=>$m['userId']===$u['id']&&$m['companyId']===$companyId);
        if(!$m||($manage&&!in_array($m['role'],['owner','planner'],true)))fail(403,'Geen toegang tot dit bedrijf.');return $m;
    }
    private function owner(array $u,?string $companyId): void { if($this->member($u,$companyId)['role']!=='owner')fail(403,'Alleen de eigenaar kan teamrechten wijzigen.'); }
    private function owned(string $key,array $u,mixed $id): int { $i=findIndex($this->m[$key],fn($x)=>$x['id']===$id&&$x['userId']===$u['id']);if($i===null)fail(404,'Niet gevonden in jouw account.');return $i; }
    private function companyView(array $u,array $company): array {
        $member=$this->member($u,$company['id']);$members=[];
        foreach($this->m['members'] as $m)if($m['companyId']===$company['id']){$user=find($this->state['users'],fn($x)=>$x['id']===$m['userId']);$members[]=['userId'=>$m['userId'],'role'=>$m['role'],'name'=>$user['name']??'Chauffeur'];}
        return array_merge($company,['role'=>$member['role'],'members'=>$members,'vehicles'=>filtered($this->m['vehicles'],fn($v)=>$v['companyId']===$company['id']),'canManage'=>in_array($member['role'],['owner','planner'],true)]);
    }
    public function stopSharing(string $userId): void {unset($this->m['sharing'][$userId]);$this->m['positions']=filtered($this->m['positions'],fn($p)=>$p['userId']!==$userId);}
    private function reportView(array $r,?array $u): array {return array_intersect_key($r,array_flip(['id','type','note','coords','createdAt','expires']))+['confirmed'=>count($r['confirmations']),'mine'=>$r['userId']===($u['id']??null),'source'=>'community'];}
    private function vehicleProfile(array $p,bool $saved=false): array {
        $r=['type'=>$p['type'],'adr'=>!empty($p['adr']),'id'=>txt($p['id']??'',60),'name'=>txt($p['name']??($saved?$p['type']:''),100),'avoid'=>array_values(array_unique(array_intersect(is_array($p['avoid']??null)?$p['avoid']:[],['motorway','toll','ferry'])))];
        foreach(['height','width','length','mass','axle'] as $key)if(isset($p[$key])&&is_numeric($p[$key])&&finite((float)$p[$key],0,200))$r[$key]=(float)$p[$key];
        if($saved){$r['companyVehicleId']=txt($p['companyVehicleId']??'',36);if(finite($p['lastUsedAt']??null,0,$this->clock+DAY))$r['lastUsedAt']=$p['lastUsedAt'];}return $r;
    }
    private function profile(array $body): array {
        $result=['settings'=>[],'places'=>[]];$s=is_array($body['settings']??null)?$body['settings']:[];
        foreach(['theme','vehicleIcon','mode','lightMode','voiceName','speechVoice','activeVehicleId'] as $k)if(is_string($s[$k]??null))$result['settings'][$k]=txt($s[$k],100);
        foreach(['autoTrips','voiceEnabled','customVoice','autoTrafficRouting'] as $k)if(is_bool($s[$k]??null))$result['settings'][$k]=$s[$k];
        foreach(['speechVolume'=>1,'kmRate'=>10] as $k=>$max)if(finite($s[$k]??null,0,$max))$result['settings'][$k]=$s[$k];
        if(is_array($s['professional']??null)&&in_array($s['professional']['type']??'',NAV_TYPES,true))$result['settings']['professional']=$this->vehicleProfile($s['professional']);
        if(is_array($s['vehicles']??null))$result['settings']['vehicles']=array_map(fn($p)=>$this->vehicleProfile($p,true),filtered(array_slice($s['vehicles'],0,25),fn($p)=>is_array($p)&&in_array($p['type']??'',NAV_TYPES,true)&&preg_match('/^[a-zA-Z0-9._-]{1,60}$/D',$p['id']??'')));
        $places=is_array($body['places']??null)?$body['places']:[];
        foreach(['home','work'] as $key)if(array_key_exists($key,$places)){if($places[$key]===null)$result['places'][$key]=null;else{$p=cleanPoint($places[$key]);if($p['label']&&$p['coords'])$result['places'][$key]=$p;}}
        foreach(['favorites'=>80,'recent'=>20] as $key=>$max)if(is_array($places[$key]??null))$result['places'][$key]=filtered(array_map(__NAMESPACE__.'\\cleanPoint',array_slice($places[$key],0,$max)),fn($p)=>$p['label']&&$p['coords']);
        return $result;
    }
    private function trip(array $u,array $b): array {
        if(!finite($b['start']??null,0,$this->clock+DAY)||!finite($b['end']??null,$b['start'],$this->clock+DAY)||$b['end']-$b['start']>31*DAY||!finite($b['meters']??null,0,20000000))fail(400,'Controleer datum, tijd en afstand van de rit.');
        $r=['id'=>validId($b['id']??null)?$b['id']:uuid(),'userId'=>$u['id'],'start'=>$b['start'],'end'=>$b['end'],'meters'=>$b['meters'],'kind'=>($b['kind']??'')==='Zakelijk'?'Zakelijk':'Privé','destination'=>txt($b['destination']??'',300),'from'=>txt($b['from']??'',300),'note'=>txt($b['note']??'',2000),'vehicleId'=>txt($b['vehicleId']??'',36),'source'=>in_array($b['source']??'',['gps','manual','import'],true)?$b['source']:'gps','updatedAt'=>$this->clock];
        foreach(['odoStart','odoEnd','fuelCost','rate','idleSeconds'] as $key)if(isset($b[$key])&&$b[$key]!==''){if(!is_numeric($b[$key])||!finite((float)$b[$key],0,$key==='rate'?10:10000000))fail(400,'Ongeldige kilometerstand of kosten.');$r[$key]=(float)$b[$key];}
        if(isset($r['odoStart'],$r['odoEnd'])&&$r['odoEnd']<$r['odoStart'])fail(400,'De eindstand moet hoger zijn dan de beginstand.');
        if(isset($b['track'])){if(!is_array($b['track'])||count($b['track'])>2000||count(array_filter($b['track'],__NAMESPACE__.'\\coordinate'))!==count($b['track']))fail(400,'Ongeldige routepunten.');$r['track']=array_map(fn($p)=>array_slice($p,0,2),$b['track']);}return $r;
    }
    private function jobAccess(array $u,mixed $id,bool $manage=false): int {
        $i=findIndex($this->state['jobs'],fn($j)=>$j['id']===$id);if($i===null)fail(404,'Werkbon niet gevonden.');$job=$this->state['jobs'][$i];
        if(!empty($job['companyId'])){$m=$this->member($u,$job['companyId']);if($manage&&!in_array($m['role'],['owner','planner'],true))fail(403,'Geen planningsrechten.');if(!$manage&&$job['driver']!==$u['id']&&!in_array($m['role'],['owner','planner'],true))fail(403,'Geen toegang tot deze werkbon.');}
        elseif($manage?($u['role']??'')!=='admin':$job['driver']!==$u['id']&&($u['role']??'')!=='admin')fail(403,'Geen toegang tot deze werkbon.');return $i;
    }
    private function jobEvent(array &$job,array $u,string $type,string $note=''): void {
        $job['updatedAt']=$this->clock;$job['history'][]=['id'=>uuid(),'type'=>$type,'by'=>$u['id'],'name'=>$u['name'],'at'=>$this->clock,'status'=>$job['status'],'note'=>txt($note,1000)];$job['history']=array_slice($job['history'],-100);
    }
    public function handle(string $path,string $method,array $b,?array $u,array $q=[]): mixed {
        if($path==='capabilities'&&$method==='GET')return ['version'=>VERSION,'accountSync'=>true,'professionalRouting'=>!empty($this->config['valhalla_url']),'basicRouting'=>['car','foot','bike'],'liveTraffic'=>true,'trafficSource'=>'NDW','trafficAwareETA'=>'reported-delays','automaticTrafficRouting'=>true,'liveSpeedCameras'=>false,'parkingPayments'=>false,'checkout'=>false,'backgroundGPS'=>false,'vision'=>['camera'=>true,'dashcam'=>true,'signScan'=>'experimental','laneWarning'=>false,'distanceWarning'=>false]];
        if($path==='catalog'&&$method==='GET')return array_replace($this->m['catalog'],['checkoutAvailable'=>false]);
        if($path==='search'&&$method==='GET')return (new Places($this->http,$this->cache,$this->config,$this->clock))->search(txt($q['q']??'',200));
        if($path==='nearby'&&$method==='POST')return (new Places($this->http,$this->cache,$this->config,$this->clock))->nearby($b);
        if($path==='reports'&&$method==='GET'){$center=[isset($q['lon'])&&is_numeric($q['lon'])?(float)$q['lon']:null,isset($q['lat'])&&is_numeric($q['lat'])?(float)$q['lat']:null];if(!coordinate($center))fail(400,'Kies een kaartlocatie.');return array_slice(array_map(fn($r)=>$this->reportView($r,$u),filtered($this->m['reports'],fn($r)=>$r['expires']>$this->clock&&distance($center,$r['coords'])<30000)),-150);}
        $u=$this->user($u);
        if($method==='GET'){
            if($path==='profile')return $this->m['profiles'][$u['id']]??['settings'=>(object)[],'places'=>['favorites'=>[],'recent'=>[]]];
            if($path==='entitlements')return $this->entitlements($u);
            if($path==='trip-deletions')return filtered($this->m['tripDeletes'],fn($x)=>$x['userId']===$u['id']);
            if($path==='expense')return $this->m['expenses'][$this->owned('expenses',$u,$q['id']??null)];
            if(in_array($path,['trips','expenses','plans','parking'],true)){
                $items=filtered($this->m[$path],fn($x)=>$x['userId']===$u['id']);
                usort($items,fn($a,$b)=>$path==='expenses'?strcmp($b['date'],$a['date']):($b[$path==='plans'?'updatedAt':'start']<=>$a[$path==='plans'?'updatedAt':'start']));
                if($path==='expenses')foreach($items as &$item){$item['hasReceipt']=!empty($item['receipt']);unset($item['receipt']);}return $path==='parking'?array_slice($items,0,100):$items;
            }
            if($path==='companies')return array_map(fn($c)=>$this->companyView($u,$c),filtered($this->m['companies'],fn($c)=>find($this->m['members'],fn($m)=>$m['userId']===$u['id']&&$m['companyId']===$c['id'])!==null));
            if($path==='invites'){$company=$q['company']??null;$this->member($u,$company,true);$out=[];foreach($this->m['invites'] as $item)if($item['companyId']===$company){$item['active']=empty($item['revoked'])&&$item['expires']>$this->clock&&$item['uses']<($item['maxUses']??30);unset($item['hash']);$out[]=$item;}return array_reverse(array_slice($out,-30));}
            if($path==='tracking')return ['enabled'=>!empty($this->m['sharing'][$u['id']]),'position'=>find($this->m['positions'],fn($x)=>$x['userId']===$u['id'])];
            if($path==='fleet'){$company=$q['company']??null;$this->member($u,$company,true);$this->configuredFeature($u,'fleet',$company);return array_map(function($p){$p['name']=find($this->state['users'],fn($x)=>$x['id']===$p['userId'])['name']??'Chauffeur';$p['stale']=$this->clock-$p['updatedAt']>90000;$p['status']=$p['stale']?'Geen recent signaal':($p['speed']===null?'Positie gedeeld':($p['speed']>1?'Onderweg':'Stilstaand'));return $p;},filtered($this->m['positions'],fn($p)=>$p['companyId']===$company&&!empty($this->m['sharing'][$p['userId']])));}
            if($path==='jobs'){if(empty($q['company']))return filtered($this->state['jobs'],fn($j)=>$j['driver']===$u['id']);$m=$this->member($u,$q['company']);return filtered($this->state['jobs'],fn($j)=>($j['companyId']??'')===$q['company']&&(in_array($m['role'],['owner','planner'],true)||$j['driver']===$u['id']));}
            if($path==='admin'){$this->admin($u);return ['catalog'=>$this->m['catalog'],'users'=>array_map(fn($x)=>array_intersect_key($x,array_flip(['id','name','email','role'])),$this->state['users']),'grants'=>$this->m['grants'],'coupons'=>array_map(function($x){unset($x['hash']);return $x;},$this->m['coupons']),'audit'=>array_slice($this->m['audit'],-80)];}
            fail(405,'Deze actie wordt niet ondersteund.');
        }
        if($method!=='POST')fail(405,'Deze actie wordt niet ondersteund.');
        if($path==='profile'){$clean=$this->profile($b);$old=$this->m['profiles'][$u['id']]??['settings'=>[],'places'=>[]];return $this->m['profiles'][$u['id']]=['settings'=>array_replace($old['settings'],$clean['settings']),'places'=>array_replace($old['places'],$clean['places']),'updatedAt'=>$this->clock];}
        if($path==='trip'){
            $this->configuredFeature($u,'trips');$r=$this->trip($u,$b);$i=findIndex($this->m['trips'],fn($x)=>$x['id']===$r['id']);
            if(find($this->m['tripDeletes'],fn($x)=>$x['id']===$r['id']&&$x['userId']===$u['id']))fail(409,'Deze rit is verwijderd. Voeg zo nodig een nieuwe rit toe.');
            if($i!==null&&$this->m['trips'][$i]['userId']!==$u['id'])fail(403,'Deze rit is van een ander account.');
            if($i===null){if(count(filtered($this->m['trips'],fn($x)=>$x['userId']===$u['id']))>=3000)fail(400,'Exporteer je ritten voordat je meer opslaat.');$this->m['trips'][]=$r;}else $this->m['trips'][$i]=array_replace($this->m['trips'][$i],$r);return $r;
        }
        if($path==='trip-delete'){
            if(!validId($b['id']??null))fail(400,'Ongeldige rit.');$old=find($this->m['trips'],fn($x)=>$x['id']===$b['id']);$deleted=find($this->m['tripDeletes'],fn($x)=>$x['id']===$b['id']&&$x['userId']===$u['id']);
            if(($old&&$old['userId']!==$u['id'])||(!$old&&!$deleted))fail(404,'Niet gevonden in jouw account.');
            $this->m['trips']=filtered($this->m['trips'],fn($x)=>$x['id']!==$b['id']);if(!$deleted)$this->m['tripDeletes'][]=['id'=>$b['id'],'userId'=>$u['id'],'deletedAt'=>$this->clock];
            foreach($this->m['expenses'] as &$expense)if($expense['userId']===$u['id']&&$expense['tripId']===$b['id'])$expense['tripId']=null;return ['ok'=>true];
        }
        if($path==='expense')return $this->expense($u,$b);
        if(in_array($path,['expense-delete','plan-delete'],true)){$key=$path==='expense-delete'?'expenses':'plans';$i=$this->owned($key,$u,$b['id']??null);array_splice($this->m[$key],$i,1);return ['ok'=>true];}
        if($path==='plan'){
            if(!is_array($b['stops']??null)||count($b['stops'])<2||count($b['stops'])>8)fail(400,'Gebruik 2 tot 8 routepunten.');$stops=array_map(__NAMESPACE__.'\\cleanPoint',$b['stops']);foreach($stops as $p)if(!$p['label']||!$p['coords'])fail(400,'Kies bij elk routepunt een gevonden adres.');
            $i=!empty($b['id'])?$this->owned('plans',$u,$b['id']):null;if($i===null&&count(filtered($this->m['plans'],fn($x)=>$x['userId']===$u['id']))>=100)fail(400,'Je kunt maximaal 100 routes bewaren.');
            $r=['id'=>$i===null?uuid():$this->m['plans'][$i]['id'],'userId'=>$u['id'],'name'=>txt($b['name']??end($stops)['label'],100),'stops'=>$stops,'type'=>in_array($b['type']??'',NAV_TYPES,true)?$b['type']:'car','avoid'=>array_values(array_intersect(is_array($b['avoid']??null)?$b['avoid']:[],['motorway','toll','ferry'])),'updatedAt'=>$this->clock];if($i===null)$this->m['plans'][]=$r;else $this->m['plans'][$i]=$r;return $r;
        }
        if(in_array($path,['report','report-confirm','report-delete'],true))return $this->reports($path,$u,$b);
        if($path==='parking-start'){
            if(!coordinate($b['coords']??null)||!txt($b['name']??''))fail(400,'Selecteer een parkeerlocatie.');if(find($this->m['parking'],fn($x)=>$x['userId']===$u['id']&&empty($x['end'])))fail(409,'Stop eerst je huidige parkeertimer.');
            $r=['id'=>uuid(),'userId'=>$u['id'],'name'=>txt($b['name']),'coords'=>array_slice($b['coords'],0,2),'start'=>$this->clock,'remindMinutes'=>finite($b['remindMinutes']??null,1,1440)?$b['remindMinutes']:60,'plate'=>txt($b['plate']??'',20),'note'=>txt($b['note']??'',500),'payment'=>false];$this->m['parking'][]=$r;return $r;
        }
        if($path==='parking-stop'){$i=$this->owned('parking',$u,$b['id']??null);if(empty($this->m['parking'][$i]['end'])){$this->m['parking'][$i]['end']=$this->clock;$this->m['parking'][$i]['note']=txt($b['note']??$this->m['parking'][$i]['note'],500);}return $this->m['parking'][$i];}
        if(in_array($path,['company','company-update','member-role','member-remove','invite','invite-revoke','join','vehicle','sharing','position','job','job-status','job-proof','job-note','job-cancel'],true))return $this->business($path,$u,$b);
        if(str_starts_with($path,'admin-')||$path==='redeem')return $this->administration($path,$u,$b);
        fail(404,'Functie niet gevonden.');
    }
    private function expense(array $u,array $b): array {
        $this->configuredFeature($u,'trips');if(!empty($b['id'])&&!validId($b['id']))fail(400,'Ongeldige uitgave.');$i=isset($b['id'])?findIndex($this->m['expenses'],fn($x)=>$x['id']===$b['id']):null;$old=$i===null?null:$this->m['expenses'][$i];if($old&&$old['userId']!==$u['id'])fail(404,'Niet gevonden in jouw account.');
        $date=$b['date']??'';$parsed=is_string($date)?\DateTimeImmutable::createFromFormat('!Y-m-d',$date):false;
        if(!$parsed||$parsed->format('Y-m-d')!==$date||!is_int($b['amountCents']??null)||!finite($b['amountCents'],1,100000000)||!in_array($b['category']??'',['fuel','charging','parking','toll','maintenance','other'],true)||!txt($b['vendor']??'',100))fail(400,'Controleer datum, bedrag, categorie en leverancier.');
        if(!empty($b['tripId'])&&!find($this->m['trips'],fn($t)=>$t['id']===$b['tripId']&&$t['userId']===$u['id']))fail(400,'Kies een rit uit je eigen account.');
        if(!$old&&count(filtered($this->m['expenses'],fn($x)=>$x['userId']===$u['id']))>=1500)fail(400,'Je kunt maximaal 1500 uitgaven bewaren.');
        $receipt=$old['receipt']??'';if(array_key_exists('receipt',$b)){if($b['receipt']===null||$b['receipt']==='')$receipt='';elseif(!image($b['receipt']))fail(400,'Kies een bonfoto van maximaal 95 kB.');else $receipt=$b['receipt'];}
        $used=0;foreach($this->m['expenses'] as $x)if($x['userId']===$u['id']&&$x['id']!==($old['id']??null))$used+=strlen($x['receipt']??'');if($used+strlen($receipt)>6000000)fail(400,'De ruimte voor bonfoto’s is vol. Verwijder eerst een oude foto; de uitgave kan zonder foto worden bewaard.');
        $r=['id'=>$old['id']??$b['id']??uuid(),'userId'=>$u['id'],'date'=>$date,'amountCents'=>$b['amountCents'],'category'=>$b['category'],'vendor'=>txt($b['vendor'],100),'kind'=>($b['kind']??'')==='Zakelijk'?'Zakelijk':'Privé','note'=>txt($b['note']??'',2000),'tripId'=>$b['tripId']??null,'receipt'=>$receipt,'createdAt'=>$old['createdAt']??$this->clock,'updatedAt'=>$this->clock];if($i===null)$this->m['expenses'][]=$r;else $this->m['expenses'][$i]=$r;return $r;
    }
    private function reports(string $path,array $u,array $b): array {
        $types=['hazard'=>90,'accident'=>60,'traffic'=>30,'roadworks'=>240,'closure'=>120,'camera'=>45];
        if($path==='report'){
            if(!isset($types[$b['type']??''])||!coordinate($b['coords']??null))fail(400,'Kies een melding en een locatie.');$this->cache->throttle('report:'.$u['id'],30000,$this->clock);$this->m['reports']=filtered($this->m['reports'],fn($r)=>$r['expires']>$this->clock);
            $r=['id'=>uuid(),'userId'=>$u['id'],'type'=>$b['type'],'coords'=>array_slice($b['coords'],0,2),'note'=>txt($b['note']??'',300),'createdAt'=>$this->clock,'expires'=>$this->clock+$types[$b['type']]*60000,'confirmations'=>[]];$this->m['reports'][]=$r;return $this->reportView($r,$u);
        }
        $i=findIndex($this->m['reports'],fn($r)=>$r['id']===($b['id']??null)&&($path==='report-delete'||$r['expires']>$this->clock));if($i===null)fail(404,'Deze melding is verlopen.');$r=&$this->m['reports'][$i];
        if($path==='report-confirm'){if($r['userId']!==$u['id']&&!in_array($u['id'],$r['confirmations'],true))$r['confirmations'][]=$u['id'];return $this->reportView($r,$u);}
        if($r['userId']!==$u['id']&&($u['role']??'')!=='admin')fail(403,'Je kunt alleen je eigen melding verwijderen.');array_splice($this->m['reports'],$i,1);return ['ok'=>true];
    }
    private function business(string $path,array $u,array $b): array {
        $companyId=$b['companyId']??null;
        if($path==='company'){
            $this->configuredFeature($u,'business');if(!txt($b['name']??'',100))fail(400,'Vul een bedrijfsnaam in.');if(count(filtered($this->m['members'],fn($m)=>$m['userId']===$u['id']&&$m['role']==='owner'))>=5)fail(400,'Je beheert al vijf bedrijven.');
            $r=['id'=>uuid(),'name'=>txt($b['name'],100),'ownerId'=>$u['id'],'createdAt'=>$this->clock];$this->m['companies'][]=$r;$this->m['members'][]=['companyId'=>$r['id'],'userId'=>$u['id'],'role'=>'owner'];return $this->companyView($u,$r);
        }
        if($path==='company-update'){
            $this->member($u,$companyId,true);$i=findIndex($this->m['companies'],fn($c)=>$c['id']===$companyId);if($i===null)fail(404,'Bedrijf niet gevonden.');if(!txt($b['name']??'',100))fail(400,'Vul een bedrijfsnaam in.');$r=&$this->m['companies'][$i];foreach(['name'=>100,'address'=>300,'email'=>200,'phone'=>40] as $k=>$max)$r[$k]=txt($b[$k]??'',$max);$r['updatedAt']=$this->clock;return $this->companyView($u,$r);
        }
        if(in_array($path,['member-role','member-remove'],true)){
            $this->owner($u,$companyId);$i=findIndex($this->m['members'],fn($m)=>$m['companyId']===$companyId&&$m['userId']===($b['userId']??null));if($i===null)fail(404,'Teamlid niet gevonden.');if($this->m['members'][$i]['role']==='owner')fail(400,'De eigenaar blijft aan dit bedrijf gekoppeld.');
            if($path==='member-role'){if(!in_array($b['role']??'',['planner','driver'],true))fail(400,'Kies planner of chauffeur.');$this->m['members'][$i]['role']=$b['role'];}
            else{if(find($this->state['jobs'],fn($j)=>($j['companyId']??null)===$companyId&&$j['driver']===$b['userId']&&!in_array($j['status'],['Afgerond','Geannuleerd'],true)))fail(409,'Dit teamlid heeft nog open opdrachten. Wijs ze opnieuw toe of rond ze eerst af.');array_splice($this->m['members'],$i,1);if(($this->m['sharing'][$b['userId']]['companyId']??null)===$companyId)$this->stopSharing($b['userId']);}
            return $this->companyView($u,find($this->m['companies'],fn($c)=>$c['id']===$companyId));
        }
        if($path==='invite'){
            $m=$this->member($u,$companyId,true);if(($b['role']??'')==='planner'&&$m['role']!=='owner')fail(403,'Alleen de eigenaar kan planners uitnodigen.');$code=strtoupper(bin2hex(random_bytes(7)));$r=['id'=>uuid(),'companyId'=>$companyId,'hash'=>hash('sha256',$code),'role'=>($b['role']??'')==='planner'?'planner':'driver','createdAt'=>$this->clock,'expires'=>$this->clock+7*DAY,'uses'=>0,'maxUses'=>is_int($b['maxUses']??null)&&finite($b['maxUses'],1,30)?$b['maxUses']:1];$this->m['invites'][]=$r;return ['id'=>$r['id'],'code'=>$code,'expires'=>$r['expires'],'role'=>$r['role'],'maxUses'=>$r['maxUses']];
        }
        if($path==='invite-revoke'){
            $this->member($u,$companyId,true);$i=findIndex($this->m['invites'],fn($x)=>$x['id']===($b['id']??null)&&$x['companyId']===$companyId);if($i===null)fail(404,'Uitnodiging niet gevonden.');if($this->m['invites'][$i]['role']==='planner')$this->owner($u,$companyId);$this->m['invites'][$i]['revoked']=$this->clock;return ['ok'=>true];
        }
        if($path==='join'){
            $this->cache->throttle('join:'.$u['id'],2000,$this->clock);$hash=hash('sha256',strtoupper(txt($b['code']??'',100)));$i=findIndex($this->m['invites'],fn($x)=>$x['hash']===$hash&&empty($x['revoked'])&&$x['expires']>$this->clock&&$x['uses']<($x['maxUses']??30));if($i===null)fail(400,'Deze bedrijfscode is ongeldig of verlopen.');$invite=&$this->m['invites'][$i];
            if(!find($this->m['members'],fn($m)=>$m['userId']===$u['id']&&$m['companyId']===$invite['companyId'])){$this->m['members'][]=['companyId'=>$invite['companyId'],'userId'=>$u['id'],'role'=>$invite['role']];$invite['uses']++;}return $this->companyView($u,find($this->m['companies'],fn($c)=>$c['id']===$invite['companyId']));
        }
        if($path==='vehicle'){
            $this->member($u,$companyId,true);if(!txt($b['name']??'',100)||!in_array($b['type']??'',NAV_TYPES,true))fail(400,'Vul een naam en voertuigtype in.');$i=!empty($b['id'])?findIndex($this->m['vehicles'],fn($v)=>$v['id']===$b['id']&&$v['companyId']===$companyId):null;if(!empty($b['id'])&&$i===null)fail(404,'Voertuig niet gevonden.');
            $r=['id'=>$i===null?uuid():$this->m['vehicles'][$i]['id'],'companyId'=>$companyId,'name'=>txt($b['name'],100),'plate'=>strtoupper(txt($b['plate']??'',20)),'type'=>$b['type'],'odometer'=>is_numeric($b['odometer']??null)&&finite((float)$b['odometer'],0,10000000)?(float)$b['odometer']:0,'maintenanceAt'=>is_numeric($b['maintenanceAt']??null)&&finite((float)$b['maintenanceAt'],0,10000000)?(float)$b['maintenanceAt']:0,'note'=>txt($b['note']??'',500),'updatedAt'=>$this->clock];if($i===null)$this->m['vehicles'][]=$r;else $this->m['vehicles'][$i]=$r;return $r;
        }
        if($path==='sharing'){
            $this->m['positions']=filtered($this->m['positions'],fn($p)=>$p['userId']!==$u['id']);
            if(!empty($b['enabled'])){$this->member($u,$companyId);$this->m['sharing'][$u['id']]=['companyId'=>$companyId,'enabledAt'=>$this->clock];}else unset($this->m['sharing'][$u['id']]);return ['enabled'=>!empty($this->m['sharing'][$u['id']])];
        }
        if($path==='position'){
            $consent=$this->m['sharing'][$u['id']]??null;if(!$consent)fail(403,'Zet het delen van je locatie eerst zelf aan.');$this->member($u,$consent['companyId']);
            if(!coordinate($b['coords']??null)||!finite($b['accuracy']??null,0,20000)||!finite($b['timestamp']??null,$this->clock-90000,$this->clock+10000))fail(400,'Geen recente, geldige GPS-positie ontvangen.');
            $vehicle=!empty($b['vehicleId'])?find($this->m['vehicles'],fn($v)=>$v['id']===$b['vehicleId']&&$v['companyId']===$consent['companyId']):null;if(!empty($b['vehicleId'])&&!$vehicle)fail(400,'Kies een voertuig uit dit bedrijf.');$this->configuredFeature($u,'fleet',$consent['companyId']);$this->cache->throttle('position:'.$u['id'],4000,$this->clock);
            $r=['userId'=>$u['id'],'companyId'=>$consent['companyId'],'coords'=>array_slice($b['coords'],0,2),'accuracy'=>$b['accuracy'],'speed'=>finite($b['speed']??null,0,120)?$b['speed']:null,'heading'=>finite($b['heading']??null,0,360)?$b['heading']:null,'vehicleId'=>$vehicle['id']??null,'updatedAt'=>$b['timestamp']];$this->m['positions']=filtered($this->m['positions'],fn($p)=>$p['userId']!==$u['id']);$this->m['positions'][]=$r;return ['ok'=>true,'updatedAt'=>$r['updatedAt']];
        }
        if($path==='job'){
            $this->configuredFeature($u,'business',$companyId);$this->member($u,$companyId,true);if(!find($this->m['members'],fn($m)=>$m['companyId']===$companyId&&$m['userId']===($b['driver']??null)))fail(400,'Kies een chauffeur uit dit bedrijf.');
            if(!txt($b['details']['Klant']??'')||!txt($b['details']['Laadadres / werkadres']??''))fail(400,'Klant en werkadres zijn verplicht.');$i=!empty($b['id'])?findIndex($this->state['jobs'],fn($j)=>$j['id']===$b['id']&&($j['companyId']??null)===$companyId):null;if(!empty($b['id'])&&$i===null)fail(404,'Werkbon niet gevonden.');$old=$i===null?null:$this->state['jobs'][$i];if($old&&$old['status']!=='Toegewezen')fail(409,'Een geaccepteerde werkbon kun je niet meer wijzigen.');
            $details=[];foreach(['Klant','Contactpersoon','Telefoon','Referentie','Laadadres / werkadres','Losadres (optioneel)','Datum en tijd','Lostijd','Werkzaamheden / lading','Gewicht','Voertuig','Instructies'] as $key)if(!empty($b['details'][$key]))$details[$key]=txt($b['details'][$key],$key==='Instructies'?2000:500);
            $r=['id'=>$old['id']??uuid(),'companyId'=>$companyId,'driver'=>$b['driver'],'details'=>$details,'status'=>'Toegewezen','createdAt'=>$old['createdAt']??$this->clock,'updatedAt'=>$this->clock,'history'=>$old['history']??[]];$this->jobEvent($r,$u,$old?'updated':'created',$old?'Opdracht bijgewerkt':'Opdracht toegewezen');if($i===null)$this->state['jobs'][]=$r;else $this->state['jobs'][$i]=$r;return $r;
        }
        $i=$this->jobAccess($u,$b['id']??null,$path==='job-cancel');$job=&$this->state['jobs'][$i];
        if($path==='job-status'){
            if($job['driver']!==$u['id'])fail(403,'Alleen de toegewezen chauffeur kan de uitvoering bevestigen.');$index=array_search($job['status'],JOB_STATES,true);if($index===false||!isset(JOB_STATES[$index+1])||JOB_STATES[$index+1]!==($b['status']??null))fail(409,'De status is inmiddels gewijzigd. Vernieuw de werkbon.');if($b['status']==='Afgerond'&&empty($job['proof']))fail(400,'Voeg eerst een ondertekend opleverbewijs toe.');$job['status']=$b['status'];$this->jobEvent($job,$u,'status',txt($b['note']??'',1000));return $job;
        }
        if($path==='job-proof'){
            if($job['driver']!==$u['id']||$job['status']!=='Uitgevoerd'||!empty($job['proof']))fail(409,'Leg een opleverbewijs vast nadat het werk is uitgevoerd. Een bestaand bewijs kan niet worden overschreven.');if(!image($b['signature']??null,499999)||!txt($b['signer']??'',100)||(!empty($b['photo'])&&!image($b['photo'],499999)))fail(400,'Naam en handtekening zijn verplicht. Kies een kleinere foto.');$job['proof']=['signer'=>txt($b['signer'],100),'notes'=>txt($b['notes']??'',2000),'signature'=>$b['signature'],'photo'=>$b['photo']??'','signedAt'=>gmdate('Y-m-d\TH:i:s',intdiv($this->clock,1000)).sprintf('.%03dZ',$this->clock%1000)];$this->jobEvent($job,$u,'proof','Ondertekend door '.$job['proof']['signer']);return $job;
        }
        if($path==='job-note'){if(in_array($job['status'],['Afgerond','Geannuleerd'],true))fail(409,'Deze werkbon is afgesloten.');if(!txt($b['note']??'',1000))fail(400,'Vul een notitie in.');$this->jobEvent($job,$u,'note',$b['note']);return $job;}
        if($path==='job-cancel'){if(in_array($job['status'],['Afgerond','Geannuleerd'],true))fail(409,'Deze werkbon is al afgesloten.');if(!txt($b['reason']??'',1000))fail(400,'Vul de reden voor annuleren in.');$job['status']='Geannuleerd';$this->jobEvent($job,$u,'cancelled',$b['reason']);return $job;}
        fail(404,'Functie niet gevonden.');
    }
    private function administration(string $path,array $u,array $b): array {
        if($path==='redeem'){
            $this->cache->throttle('redeem:'.$u['id'],3000,$this->clock);$hash=hash('sha256',strtoupper(txt($b['code']??'',60)));$i=findIndex($this->m['coupons'],fn($x)=>$x['hash']===$hash&&$x['expires']>$this->clock);if($i===null)fail(400,'Deze code is ongeldig, gebruikt of verlopen.');$coupon=&$this->m['coupons'][$i];if(count($coupon['usedBy'])>=$coupon['maxUses']||in_array($u['id'],$coupon['usedBy'],true))fail(400,'Deze code is ongeldig, gebruikt of verlopen.');
            $this->m['grants'][]=['id'=>uuid(),'userId'=>$u['id'],'features'=>$coupon['features'],'createdAt'=>$this->clock,'expires'=>$this->clock+$coupon['days']*DAY,'category'=>'all','by'=>'code'];$coupon['usedBy'][]=$u['id'];return $this->entitlements($u);
        }
        $this->admin($u);
        if($path==='admin-catalog'){
            $i=findIndex($this->m['catalog']['products'],fn($p)=>$p['id']===($b['id']??null));if($i===null)fail(404,'Pakket niet gevonden.');$p=&$this->m['catalog']['products'][$i];if(in_array($p['id'],['basic-car','basic-foot'],true)&&($b['priceCents']??null)!==0)fail(400,'Auto en wandelen blijven gratis.');$price=$b['priceCents']??null;if($price!==null&&(!is_int($price)||!finite($price,0,9999999)))fail(400,'Gebruik een geldig bedrag in centen.');$p['priceCents']=$price;$p['name']=txt($b['name']??$p['name'],100);if(is_bool($b['enabled']??null))$p['enabled']=$b['enabled'];return $p;
        }
        if($path==='admin-grant'){
            if(!find($this->state['users'],fn($x)=>$x['id']===($b['userId']??null))||!is_array($b['features']??null)||!count($b['features'])||array_diff($b['features'],FEATURES)||!finite($b['expires']??null,$this->clock+60000,$this->clock+5*365*DAY))fail(400,'Kies een account, functies en einddatum.');
            $r=['id'=>uuid(),'userId'=>$b['userId'],'features'=>array_values(array_unique($b['features'])),'expires'=>$b['expires'],'createdAt'=>$this->clock,'category'=>in_array($b['category']??'',NAV_TYPES,true)?$b['category']:'all','by'=>$u['id']];$this->m['grants'][]=$r;$this->m['audit'][]=['by'=>$u['id'],'action'=>'grant','userId'=>$b['userId'],'at'=>$this->clock,'features'=>$r['features']];return $r;
        }
        if($path==='admin-grant-revoke'){$i=findIndex($this->m['grants'],fn($g)=>$g['id']===($b['id']??null));if($i===null)fail(404,'Toegang niet gevonden.');$this->m['grants'][$i]['revoked']=$this->clock;$g=$this->m['grants'][$i];$this->m['audit'][]=['by'=>$u['id'],'action'=>'revoke','userId'=>$g['userId'],'at'=>$this->clock,'features'=>$g['features']];return ['ok'=>true];}
        if($path==='admin-coupon'){
            $code=strtoupper(txt($b['code']??'',60));if(strlen($code)<6||!finite($b['days']??null,1,365)||!is_int($b['uses']??null)||!finite($b['uses'],1,1000)||!is_array($b['features']??null)||!count($b['features'])||array_diff($b['features'],FEATURES))fail(400,'Gebruik een code van 6 tekens, geldige functies, dagen en aantal.');$hash=hash('sha256',$code);if(find($this->m['coupons'],fn($x)=>$x['hash']===$hash))fail(409,'Deze code bestaat al.');
            $r=['id'=>uuid(),'hash'=>$hash,'name'=>txt($b['name']??substr($code,0,3).'…',80),'features'=>$b['features'],'days'=>$b['days'],'maxUses'=>$b['uses'],'usedBy'=>[],'expires'=>$this->clock+365*DAY,'createdAt'=>$this->clock];$this->m['coupons'][]=$r;return ['id'=>$r['id'],'name'=>$r['name']];
        }
        if($path==='admin-coupon-revoke'){$i=findIndex($this->m['coupons'],fn($x)=>$x['id']===($b['id']??null));if($i===null)fail(404,'Code niet gevonden.');$this->m['coupons'][$i]['expires']=$this->clock;$this->m['audit'][]=['by'=>$u['id'],'action'=>'coupon-revoke','at'=>$this->clock];return ['ok'=>true];}
        fail(404,'Functie niet gevonden.');
    }
}
