<?php
declare(strict_types=1);
$root=$_SERVER['DOCUMENT_ROOT'];$path=parse_url($_SERVER['REQUEST_URI'],PHP_URL_PATH);
if(str_starts_with($path,'/api/')){require $root.'/api/index.php';return true;}
if($path==='/install.php'){require $root.'/install.php';return true;}
if($path==='/'||$path==='/index.php'){require $root.'/index.php';return true;}
if(str_starts_with($path,'/assets/')&&preg_match('~^/assets/[a-z0-9-]+\.(js|css|svg)$~D',$path)&&is_file($root.$path))return false;
http_response_code(404);echo 'Not found';return true;
