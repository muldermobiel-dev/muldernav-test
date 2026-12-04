<?php
declare(strict_types=1);
use MulderNav\{App,ApiError,Cache,Http,StateStore};
require_once dirname(__DIR__,2).'/private/bootstrap.php';
header('Content-Type: application/json; charset=utf-8');header('Cache-Control: no-store');header('X-Content-Type-Options: nosniff');
try {
    $config=MulderNav\configuration();MulderNav\requestGuard($config);$method=$_SERVER['REQUEST_METHOD']??'GET';$uri=parse_url($_SERVER['REQUEST_URI']??'/api/',PHP_URL_PATH);$path=isset($_GET['route'])&&is_string($_GET['route'])?trim($_GET['route'],'/'):trim(substr($uri,5),'/');unset($_GET['route']);
    if(!preg_match('~^[a-z0-9/-]*$~D',$path))MulderNav\fail(404,'Niet beschikbaar.');
    $body=[];if($method==='POST'){
        if(strtolower(trim(explode(';',$_SERVER['CONTENT_TYPE']??'')[0]))!=='application/json')MulderNav\fail(415,'Gebruik JSON voor dit verzoek.');
        $raw=file_get_contents('php://input',false,null,0,800001);if($raw===false||strlen($raw)>800000)MulderNav\fail(413,'Bestand te groot.');
        try{$body=json_decode($raw?:'{}',true,512,JSON_THROW_ON_ERROR);}catch(JsonException){MulderNav\fail(400,'Ongeldige JSON.');}if(!is_array($body)||array_is_list($body)&&$body!==[])MulderNav\fail(400,'Ongeldige JSON.');
    }
    foreach($_GET as $value)if(!is_string($value))MulderNav\fail(400,'Ongeldige zoekparameters.');
    $store=new StateStore($config['database']);$cache=new Cache($config['cache_directory']??dirname(__DIR__,2).'/private/cache');$http=new Http();$cookie=null;
    $run=function(array &$state)use($config,$cache,$http,$path,$method,$body,&$cookie){$app=new App($state,$config,$cache,$http,MulderNav\now());$result=$app->handle($path,$method,$body,$_GET,$_COOKIE['mn']??null);$cookie=$app->cookie;return $result;};
    if(App::writes($path,$method))$result=$store->transaction($run);else{$state=$store->read();$result=$run($state);}
    if($cookie!==null)setcookie('mn',$cookie,['expires'=>$cookie===''?time()-3600:time()+30*86400,'path'=>'/','secure'=>empty($config['development']),'httponly'=>true,'samesite'=>'Strict']);
    echo json_encode($result,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES);
}catch(ApiError $error){http_response_code($error->status);echo json_encode(['error'=>$error->getMessage()],JSON_UNESCAPED_UNICODE);}
catch(Throwable $error){error_log('MulderNav API: '.get_class($error));http_response_code(503);echo json_encode(['error'=>'Server of database tijdelijk niet beschikbaar. Controleer je installatie.']);}
