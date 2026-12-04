<?php
declare(strict_types=1);
namespace MulderNav;

const VERSION = '0.80';
const DAY = 86400000;
const NAV_TYPES = ['car','foot','bike','truck','bus','van','motor','moped','camper','trailer','tractor','boat','inland'];
const FEATURES = ['vision','professional','fleet','business','trips'];
const JOB_STATES = ['Toegewezen','Geaccepteerd','Aangekomen','Uitgevoerd','Afgerond'];

final class ApiError extends \RuntimeException {
    public function __construct(public readonly int $status, string $message) { parent::__construct($message); }
}
function fail(int $status, string $message): never { throw new ApiError($status, $message); }
function now(): int { return (int) floor(microtime(true) * 1000); }
function txt(mixed $value, int $max = 200): string {
    $value = is_scalar($value) ? trim((string)$value) : '';
    return function_exists('mb_substr') ? mb_substr($value, 0, $max) : preg_replace('/^(.{0,'.$max.'}).*$/us', '$1', $value);
}
function finite(mixed $value, float $min, float $max): bool { return (is_int($value) || is_float($value)) && is_finite((float)$value) && $value >= $min && $value <= $max; }
function coordinate(mixed $p): bool { return is_array($p) && count($p) >= 2 && finite($p[0] ?? null, -180, 180) && finite($p[1] ?? null, -90, 90); }
function uuid(): string { $b = random_bytes(16); $b[6] = chr((ord($b[6]) & 15) | 64); $b[8] = chr((ord($b[8]) & 63) | 128); return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($b), 4)); }
function validId(mixed $id): bool { return is_string($id) && preg_match('/^[a-f0-9-]{36}$/iD', $id) === 1; }
function distance(array $a, array $b): float {
    $p1 = deg2rad($a[1]); $p2 = deg2rad($b[1]);
    $h = sin(($p2-$p1)/2)**2 + cos($p1)*cos($p2)*sin(deg2rad($b[0]-$a[0])/2)**2;
    return 12742000 * atan2(sqrt($h), sqrt(max(0, 1-$h)));
}
function findIndex(array $items, callable $predicate): ?int { foreach ($items as $i => $item) if ($predicate($item)) return $i; return null; }
function find(array $items, callable $predicate): ?array { $i = findIndex($items, $predicate); return $i === null ? null : $items[$i]; }
function filtered(array $items, callable $predicate): array { return array_values(array_filter($items, $predicate)); }
function cleanPoint(mixed $p): array { return ['label'=>txt($p['label']??'',300), 'coords'=>coordinate($p['coords']??null)?array_slice($p['coords'],0,2):null]; }
function image(mixed $value, int $max = 130000): bool { return is_string($value) && strlen($value) <= $max && preg_match('~^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$~D', $value) === 1; }
function catalog(): array {
    $products = [
        ['id'=>'basic-car','name'=>'Auto','category'=>'car','priceCents'=>0,'features'=>[],'enabled'=>true],
        ['id'=>'basic-foot','name'=>'Wandelen','category'=>'foot','priceCents'=>0,'features'=>[],'enabled'=>true],
        ['id'=>'vision','name'=>'Vision Pro','category'=>'all','priceCents'=>null,'features'=>['vision'],'enabled'=>true]
    ];
    foreach (['truck'=>'Vrachtwagen','bus'=>'Bus','van'=>'Bestelbus','motor'=>'Motor','moped'=>'Brommer / scooter','camper'=>'Camper','trailer'=>'Auto met aanhanger','tractor'=>'Tractor','boat'=>'Recreatievaart','inland'=>'Binnenvaart','bike'=>'Fiets'] as $type=>$name) $products[]=['id'=>'nav-'.$type,'name'=>$name,'category'=>$type,'priceCents'=>null,'features'=>['professional'],'enabled'=>true];
    $products[]=['id'=>'business','name'=>'Business & Fleet','category'=>'business','priceCents'=>null,'features'=>['business','fleet','trips'],'enabled'=>true];
    return ['products'=>$products,'themes'=>[['id'=>'blue','name'=>'Ocean','color'=>'#398ff6'],['id'=>'mint','name'=>'Emerald','color'=>'#16b88a'],['id'=>'purple','name'=>'Neon','color'=>'#a56bff'],['id'=>'orange','name'=>'Sunset','color'=>'#ff8a32']],'currency'=>'EUR','checkoutAvailable'=>false];
}
function emptyMobility(): array { $result=['schema'=>2]; foreach (['profiles','trips','tripDeletes','expenses','plans','reports','companies','members','invites','vehicles','positions','sharing','parking','grants','coupons','audit'] as $key) $result[$key]=[]; $result['catalog']=catalog(); return $result; }
function emptyState(): array { return ['users'=>[], 'jobs'=>[], 'sessions'=>[], 'mobility'=>emptyMobility()]; }

/** Private on-disk cache; keys never become user-controlled filesystem paths. */
final class Cache {
    public function __construct(private string $directory) {
        if (!is_dir($directory) && !mkdir($directory,0700,true) && !is_dir($directory)) throw new \RuntimeException('Cachemap niet beschikbaar.');
    }
    private function path(string $key): string { return $this->directory.'/'.hash('sha256',$key).'.cache'; }
    public function get(string $key): ?array {
        $file=$this->path($key); if (!is_file($file)) return null;
        $raw=file_get_contents($file); if ($raw===false || strlen($raw)>14000000) return null;
        $value=json_decode($raw,true); return is_array($value)?$value:null;
    }
    public function put(string $key, mixed $value, ?int $at=null): void {
        $file=$this->path($key); $tmp=$file.'.'.bin2hex(random_bytes(5));
        if (file_put_contents($tmp,json_encode(['at'=>$at??now(),'value'=>$value],JSON_THROW_ON_ERROR),LOCK_EX)===false) throw new \RuntimeException('Cache opslaan mislukt.');
        chmod($tmp,0600); if (!rename($tmp,$file)) { @unlink($tmp); throw new \RuntimeException('Cache opslaan mislukt.'); }
        if(random_int(1,30)===1){$files=glob($this->directory.'/*.cache')?:[];if(count($files)>256){usort($files,fn($a,$b)=>filemtime($b)<=>filemtime($a));foreach(array_slice($files,256) as $old)if($old!==$file)@unlink($old);}}
    }
    public function throttle(string $key, int $ms, ?int $at=null): void {
        $file=$this->path('limit:'.$key); $handle=fopen($file,'c+'); if (!$handle) fail(503,'Probeer het later opnieuw.');
        try { if (!flock($handle,LOCK_EX)) fail(503,'Probeer het later opnieuw.'); $last=(int)stream_get_contents($handle); $clock=$at??now(); if ($last && $clock-$last<$ms) fail(429,'Wacht even voordat je dit opnieuw doet.'); ftruncate($handle,0); rewind($handle); fwrite($handle,(string)$clock); fflush($handle); }
        finally { flock($handle,LOCK_UN); fclose($handle); }
    }
}

final class Http {
    public function __construct(private $transport=null) {}
    public function request(string $url, string $method='GET', ?string $body=null, int $seconds=13, int $limit=4000000): array {
        if ($this->transport) return ($this->transport)($url,$method,$body,$seconds,$limit);
        if (!function_exists('curl_init')) fail(503,'Activeer de PHP cURL-extensie op je hosting.');
        $parts=parse_url($url); if (($parts['scheme']??'')!=='https' || isset($parts['user']) || isset($parts['pass'])) fail(503,'Gebruik een geldige HTTPS-provider.');
        $data=''; $tooLarge=false; $curl=curl_init($url);
        curl_setopt_array($curl,[CURLOPT_CUSTOMREQUEST=>$method,CURLOPT_FOLLOWLOCATION=>false,CURLOPT_CONNECTTIMEOUT=>min(7,$seconds),CURLOPT_TIMEOUT=>$seconds,CURLOPT_SSL_VERIFYPEER=>true,CURLOPT_SSL_VERIFYHOST=>2,CURLOPT_ENCODING=>'',CURLOPT_USERAGENT=>'MulderNav/'.VERSION.' (+https://nav.eetbijmulders.nl/)',CURLOPT_HTTPHEADER=>['Accept: application/json, application/xml;q=0.8','Content-Type: '.($method==='POST'&&str_starts_with($body??'','{')?'application/json':'application/x-www-form-urlencoded')],CURLOPT_WRITEFUNCTION=>static function($ch,$chunk)use(&$data,&$tooLarge,$limit){if(strlen($data)+strlen($chunk)>$limit){$tooLarge=true;return 0;}$data.=$chunk;return strlen($chunk);}]);
        if ($body!==null) curl_setopt($curl,CURLOPT_POSTFIELDS,$body);
        $ok=curl_exec($curl);$status=(int)curl_getinfo($curl,CURLINFO_RESPONSE_CODE);curl_close($curl);
        if ($ok===false || $tooLarge) throw new \RuntimeException('Externe dienst tijdelijk niet bereikbaar.');
        return ['status'=>$status,'body'=>$data];
    }
    public function json(string $url,string $method='GET',?array $body=null,int $seconds=13): ?array {
        $response=$this->request($url,$method,$body===null?null:json_encode($body,JSON_THROW_ON_ERROR),$seconds);
        if ($response['status']<200||$response['status']>=300) return null;
        $value=json_decode($response['body'],true,512,JSON_THROW_ON_ERROR);return is_array($value)?$value:null;
    }
}
