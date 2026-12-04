<?php
declare(strict_types=1);
require dirname(__DIR__).'/hosting/private/bootstrap.php';
use MulderNav\StateStore;
$dsn=getenv('MULDERNAV_MYSQL_DSN')?:'sqlite::memory:';
$config=['dsn'=>$dsn,'user'=>getenv('MULDERNAV_MYSQL_USER')?:'','password'=>getenv('MULDERNAV_MYSQL_PASSWORD')?:''];
$store=new StateStore($config);$store->initialize();$before=$store->read();
if($before['users'])throw new RuntimeException('Use an empty test database.');
$store->transaction(function(array &$state){$state['users'][]=['id'=>'test','name'=>'Fixture'];});
try{$store->transaction(function(array &$state){$state['users'][0]['name']='Wrong';throw new RuntimeException('Simulated failed write');});}catch(RuntimeException){}
if($store->read()['users'][0]['name']!=='Fixture')throw new RuntimeException('Rollback failed.');
$again=new StateStore($config);
if($dsn!=='sqlite::memory:'&&$again->read()['users'][0]['name']!=='Fixture')throw new RuntimeException('Persistence failed.');
$store->transaction(function(array &$state){$state=MulderNav\emptyState();});
echo json_encode(['ok'=>true,'driver'=>str_starts_with($dsn,'mysql:')?'mysql':'sqlite']);
