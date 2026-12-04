<?php
declare(strict_types=1);
namespace MulderNav;

final class App {
    private Mobility $mobility;
    private Traffic $traffic;
    private Routing $routing;
    public ?string $cookie=null;
    public function __construct(private array &$state,private array $config,private Cache $cache,private Http $http,private int $clock) {
        $this->mobility=new Mobility($state,$config,$cache,$http,$clock);$this->traffic=new Traffic($http,$cache,$clock);$this->routing=new Routing($http,$cache,$config,$this->traffic,$this->mobility,$clock);
    }
    private function publicUser(array $u): array {return array_intersect_key($u,array_flip(['id','name','email','role']))+['avatar'=>$u['avatar']??''];}
    private function identity(?string $token): ?array {
        if(!$token||!preg_match('/^[a-f0-9]{64}$/D',$token))return null;$key=hash('sha256',$token);
        foreach($this->state['sessions'] as $entry)if(is_array($entry)&&count($entry)===2&&$entry[0]===$key&&($entry[1]['expires']??0)>$this->clock)return find($this->state['users'],fn($u)=>$u['id']===$entry[1]['user']);return null;
    }
    public static function writes(string $path,string $method): bool {return $method==='POST'&&!in_array($path,['basic-route','navigation-route','route-review','speed-limit','mobility/nearby'],true)||$path==='logout';}
    public function handle(string $path,string $method,array $b,array $q=[],?string $token=null): mixed {
        $u=$this->identity($token);
        if(str_starts_with($path,'mobility/'))return $this->mobility->handle(substr($path,9),$method,$b,$u,$q);
        if($path==='health')return ['app'=>'MulderNav','database'=>true,'installed'=>find($this->state['users'],fn($x)=>($x['role']??'')==='admin')!==null,'version'=>VERSION,'runtime'=>'php','origin'=>$this->config['origin']];
        if($path==='me')return $u?$this->publicUser($u):null;
        if(in_array($path,['basic-route','navigation-route','route-review','speed-limit'],true)){
            if($method!=='POST')fail(405,'Deze actie wordt niet ondersteund.');return match($path){'route-review'=>$this->routing->review($b,$u),'speed-limit'=>(new Places($this->http,$this->cache,$this->config,$this->clock))->speedLimit($b),default=>$this->routing->route($b,$u)};
        }
        if($path==='traffic'&&$method==='GET'){
            $bbox=null;if(isset($q['bbox'])){$bbox=array_map(static fn($v)=>is_numeric($v)?(float)$v:null,explode(',',$q['bbox']));if(count($bbox)!==4||!coordinate(array_slice($bbox,0,2))||!coordinate(array_slice($bbox,2,2))||$bbox[0]>$bbox[2]||$bbox[1]>$bbox[3])fail(400,'Ongeldig kaartgebied.');}$feed=$this->traffic->snapshot();if($bbox)$feed['items']=filtered($feed['items'],function($item)use($bbox){$points=$item['geometry']['type']==='Point'?[$item['geometry']['coordinates']]:$item['geometry']['coordinates'];$xs=array_column($points,0);$ys=array_column($points,1);return max($xs)>=$bbox[0]&&min($xs)<=$bbox[2]&&max($ys)>=$bbox[1]&&min($ys)<=$bbox[3];});return $feed;
        }
        if($path==='login'||$path==='register'){
            if($method!=='POST')fail(405,'Deze actie wordt niet ondersteund.');$email=strtolower(txt($b['email']??'',200));$password=is_string($b['password']??null)?$b['password']:'';$i=findIndex($this->state['users'],fn($x)=>$x['email']===$email);
            $this->cache->throttle('auth:'.hash('sha256',$email),750,$this->clock);
            if($path==='register'){
                if(!$this->state['users'])fail(503,'Maak eerst je beheeraccount aan via de installatiepagina.');
                if($i!==null||!filter_var($email,FILTER_VALIDATE_EMAIL)||strlen($password)<10||strlen($password)>1024||str_contains($password,"\0")||!txt($b['name']??'',100))fail(400,'Gebruik een unieke e-mail, naam en wachtwoord van minimaal 10 tekens.');
                $this->state['users'][]=['id'=>uuid(),'email'=>$email,'name'=>txt($b['name'],100),'role'=>'driver','passwordHash'=>Passwords::hash($password)];$i=count($this->state['users'])-1;
            }elseif($i===null||!Passwords::verify($password,$this->state['users'][$i]))fail(401,'Onjuiste inloggegevens');
            $account=&$this->state['users'][$i];if(!isset($account['passwordHash'])){$account['passwordHash']=Passwords::hash($password);unset($account['hash'],$account['salt']);}
            $token=bin2hex(random_bytes(32));$this->state['sessions']=filtered($this->state['sessions'],fn($x)=>is_array($x)&&($x[1]['expires']??0)>$this->clock);$this->state['sessions'][]=[hash('sha256',$token),['user'=>$account['id'],'expires'=>$this->clock+30*DAY]];$this->cookie=$token;return $this->publicUser($account);
        }
        if($path==='recover-admin'&&$method==='POST'){
            $email=strtolower(txt($b['email']??'',200));$password=is_string($b['password']??null)?$b['password']:'';$code=(string)($this->config['admin_recovery_code']??'');$allowedEmail=strtolower($this->config['admin_email']??'');
            if(!$code||!$allowedEmail||$email!==$allowedEmail||strlen($password)<10||strlen($password)>1024)fail(403,'Herstel niet beschikbaar.');$this->cache->throttle('admin-recovery',2000,$this->clock);if(!hash_equals(hash('sha256',$code),hash('sha256',txt($b['code']??'',200))))fail(403,'Ongeldige herstelcode.');$i=findIndex($this->state['users'],fn($x)=>$x['email']===$email&&($x['role']??'')==='admin');if($i===null||($this->state['users'][$i]['recoveryUsed']??null)===$code)fail(403,'Herstel niet beschikbaar.');$account=&$this->state['users'][$i];$account['passwordHash']=Passwords::hash($password);unset($account['salt'],$account['hash']);$account['recoveryUsed']=$code;$this->state['sessions']=filtered($this->state['sessions'],fn($s)=>$s[1]['user']!==$account['id']);return ['ok'=>true];
        }
        if(!$u)fail(401,'Log eerst in');
        if($path==='migration-export'&&$method==='POST'){
            if(($u['role']??'')!=='admin')fail(403,'Alleen de beheerder kan een verhuiskopie maken.');$password=is_string($b['password']??null)?$b['password']:'';$this->cache->throttle('migration-export:'.$u['id'],2000,$this->clock);
            if(($b['target']??'')!==$this->config['origin']||strlen($password)<10||strlen($password)>1024||!Passwords::verify($password,$u))fail(403,'Controleer je wachtwoord en het doeldomein.');
            $copy=$this->state;$copy['sessions']=[];$copy['mobility']['positions']=[];$copy['mobility']['sharing']=[];foreach($copy['users'] as &$account)unset($account['recoveryUsed']);return ['format'=>'muldernav-migration','version'=>1,'createdAt'=>$this->clock,'target'=>$this->config['origin'],'state'=>$copy];
        }
        if($path==='vision-status'||$path==='vision-trial'){
            $i=findIndex($this->state['users'],fn($x)=>$x['id']===$u['id']);if($path==='vision-trial'){if($method!=='POST')fail(405,'Deze actie wordt niet ondersteund.');if(empty($this->state['users'][$i]['visionStarted']))$this->state['users'][$i]['visionStarted']=$this->clock;}$u=$this->state['users'][$i];$access=$this->mobility->entitlements($u);$expires=$u['visionStarted']??0;if($expires)$expires+=7*DAY;foreach($access['grants'] as $grant)if(in_array('vision',$grant['features'],true))$expires=max($expires,$grant['expires']);return ['active'=>in_array('vision',$access['features'],true),'admin'=>($u['role']??'')==='admin','used'=>!empty($u['visionStarted']),'expires'=>$expires];
        }
        if($path==='logout'){$this->mobility->stopSharing($u['id']);$key=hash('sha256',$token??'');$this->state['sessions']=filtered($this->state['sessions'],fn($s)=>$s[0]!==$key);$this->cookie='';return ['ok'=>true];}
        if($path==='profile'&&$method==='POST'){$i=findIndex($this->state['users'],fn($x)=>$x['id']===$u['id']);$this->state['users'][$i]['name']=txt($b['name']??$u['name'],100);if(image($b['avatar']??null,749999))$this->state['users'][$i]['avatar']=$b['avatar'];return $this->publicUser($this->state['users'][$i]);}
        if($path==='users'&&($u['role']??'')==='admin')return array_map(fn($x)=>$this->publicUser($x),$this->state['users']);
        if($path==='activate-admin'&&$method==='POST'){
            $email=strtolower($this->config['admin_email']??'');$code=$this->config['admin_activation_code']??'';if(!$email||!$code||$u['email']!==$email||find($this->state['users'],fn($x)=>($x['role']??'')==='admin'))fail(403,'Activatie niet beschikbaar.');if(!hash_equals(hash('sha256',$code),hash('sha256',txt($b['code']??'',200))))fail(403,'Ongeldige activatiecode.');$i=findIndex($this->state['users'],fn($x)=>$x['id']===$u['id']);$this->state['users'][$i]['role']='admin';return $this->publicUser($this->state['users'][$i]);
        }
        if($path==='jobs'){
            if($method==='GET')return filtered($this->state['jobs'],fn($j)=>($u['role']??'')==='admin'||$j['driver']===$u['id']);if($method!=='POST')fail(405,'Deze actie wordt niet ondersteund.');if(($u['role']??'')!=='admin')fail(403,'Geen planningsrechten.');if(!find($this->state['users'],fn($x)=>$x['id']===($b['driver']??null))||!txt($b['details']['Klant']??'')||!txt($b['details']['Laadadres / werkadres']??''))fail(400,'Klant, adres en chauffeur zijn verplicht.');$details=[];foreach($b['details'] as $key=>$value)$details[txt($key,100)]=txt($value,2000);$job=['id'=>uuid(),'driver'=>$b['driver'],'details'=>$details,'status'=>'Toegewezen'];$this->state['jobs'][]=$job;return $job;
        }
        if(in_array($path,['jobproof','jobstatus'],true)&&$method==='POST')return $this->mobility->handle($path==='jobproof'?'job-proof':'job-status',$method,$b,$u);
        fail(404,'Niet beschikbaar.');
    }
}
