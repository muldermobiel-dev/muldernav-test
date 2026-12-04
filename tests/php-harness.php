<?php
declare(strict_types=1);
require dirname(__DIR__).'/hosting/private/bootstrap.php';
use MulderNav\{App,ApiError,Cache,Http,Mobility,RoutePolicy,Routing,Traffic,StateStore};
$input=json_decode(stream_get_contents(STDIN),true,512,JSON_THROW_ON_ERROR);
$state=$input['state']??MulderNav\emptyState();$state['mobility']=array_replace(MulderNav\emptyMobility(),$state['mobility']??[]);
$clock=$input['clock']??1800000000000;$aliases=[];$results=[];$requests=[];$upstream=$input['upstream']??[];
$dir=sys_get_temp_dir().'/muldernav-php-'.bin2hex(random_bytes(6));$cache=new Cache($dir);
$http=new Http(function($url,$method,$body)use(&$upstream,&$requests){$requests[]=['url'=>$url,'method'=>$method,'body'=>$body===null?null:json_decode($body,true)];if(!$upstream)throw new RuntimeException('Unexpected upstream request: '.$url);$response=array_shift($upstream);if(isset($response['expect'])&&!str_contains($url,$response['expect']))throw new RuntimeException('Unexpected upstream URL: '.$url);if(isset($response['throw']))throw new RuntimeException($response['throw']);return ['status'=>$response['status']??200,'body'=>isset($response['raw'])?$response['raw']:json_encode($response['json']??[],JSON_THROW_ON_ERROR)];});
$config=['origin'=>'https://nav.eetbijmulders.nl','valhalla_url'=>'https://router.invalid','overpass_url'=>'https://overpass.invalid/interpreter'];
$resolve=function($value)use(&$resolve,&$aliases){if(is_string($value)&&str_starts_with($value,'$')){$parts=explode('.',substr($value,1));$out=$aliases[array_shift($parts)]??null;foreach($parts as $key)$out=$out[$key]??null;return $out;}if(is_array($value))foreach($value as &$item)$item=$resolve($item);return $value;};
foreach($input['calls']??[] as $call){$clock+=$call['advance']??0;$before=$state;$call=$resolve($call);$u=MulderNav\find($state['users'],fn($x)=>$x['id']===($call['user']??null));$mobility=new Mobility($state,$config,$cache,$http,$clock);$traffic=new Traffic($http,$cache,$clock);$routing=new Routing($http,$cache,$config,$traffic,$mobility,$clock);
    try{
        $data=match($call['scope']??'mobility'){
            'app'=>(new App($state,$config,$cache,$http,$clock))->handle($call['path'],$call['method']??(isset($call['body'])?'POST':'GET'),$call['body']??[],$call['query']??[],$call['token']??null),
            'route'=>$routing->route($call['body'],$u),
            'review'=>$routing->review($call['body'],$u),
            'parse-traffic'=>Traffic::parse($call['xml'],$clock),
            'payload'=>Routing::payload($call['body'],$clock),
            'policy'=>RoutePolicy::inspect($call['route'],$call['type'],$call['avoid']??[],$clock),
            default=>$mobility->handle($call['path'],$call['method']??(isset($call['body'])?'POST':'GET'),$call['body']??[],$u,$call['query']??[])
        };$result=['status'=>200,'data'=>$data];
    }catch(ApiError $e){$state=$before;$result=['status'=>$e->status,'data'=>['error'=>$e->getMessage()]];}
    catch(Throwable $e){$state=$before;$result=['status'=>503,'data'=>['error'=>$e->getMessage(),'type'=>get_class($e)]];}
    $results[]=$result;if(isset($call['as']))$aliases[$call['as']]=$result['data'];
}
echo json_encode(['results'=>$results,'state'=>$state,'requests'=>$requests],JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES);
foreach(glob($dir.'/*') as $file)unlink($file);rmdir($dir);
