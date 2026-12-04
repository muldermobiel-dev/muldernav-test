<?php
declare(strict_types=1);
namespace MulderNav;
require_once __DIR__.'/Core.php';
require_once __DIR__.'/StateStore.php';
require_once __DIR__.'/Passwords.php';
require_once __DIR__.'/Places.php';
require_once __DIR__.'/RoutePolicy.php';
require_once __DIR__.'/Traffic.php';
require_once __DIR__.'/Routing.php';
require_once __DIR__.'/Mobility.php';
require_once __DIR__.'/App.php';

function configuration(): array {
    $file=__DIR__.'/config.php';if(!is_file($file))fail(503,'Vul eerst private/config.php in en open daarna /install.php.');$config=require $file;
    if(!is_array($config)||($config['origin']??'')!=='https://nav.eetbijmulders.nl'&&empty($config['development']))fail(503,'Controleer het ingestelde webadres in config.php.');return $config;
}
function secureRequest(array $config): bool {
    if(($_SERVER['HTTPS']??'')==='on'||($_SERVER['HTTPS']??'')==='1')return true;
    return in_array($_SERVER['REMOTE_ADDR']??'',$config['trusted_proxy_ips']??['127.0.0.1','::1'],true)&&strtolower($_SERVER['HTTP_X_FORWARDED_PROTO']??'')==='https';
}
function requestGuard(array $config): void {
    if(empty($config['development'])&&!secureRequest($config))fail(400,'Gebruik HTTPS voor MulderNav.');
    if(($_SERVER['REQUEST_METHOD']??'GET')==='POST'&&isset($_SERVER['HTTP_ORIGIN'])&&$_SERVER['HTTP_ORIGIN']!==$config['origin'])fail(403,'Dit verzoek komt niet van je MulderNav-website.');
}
