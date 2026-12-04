<?php
declare(strict_types=1);
namespace MulderNav;

/** One transaction protects writes, ownership checks and idempotent retry IDs. */
final class StateStore {
    private \PDO $pdo;
    public function __construct(array $config) {
        $dsn=$config['dsn']??('mysql:host='.($config['host']??'localhost').';port='.(int)($config['port']??3306).';dbname='.($config['name']??'').';charset=utf8mb4');
        $this->pdo=new \PDO($dsn,$config['user']??'', $config['password']??'',[\PDO::ATTR_ERRMODE=>\PDO::ERRMODE_EXCEPTION,\PDO::ATTR_EMULATE_PREPARES=>false,\PDO::ATTR_DEFAULT_FETCH_MODE=>\PDO::FETCH_ASSOC]);
    }
    public function initialize(): void {
        $sqlite=$this->pdo->getAttribute(\PDO::ATTR_DRIVER_NAME)==='sqlite';
        $this->pdo->exec($sqlite?'CREATE TABLE IF NOT EXISTS muldernav_state (id INTEGER PRIMARY KEY, payload TEXT NOT NULL)':'CREATE TABLE IF NOT EXISTS muldernav_state (id INT PRIMARY KEY, payload LONGTEXT NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');
        $statement=$this->pdo->prepare($sqlite?'INSERT OR IGNORE INTO muldernav_state(id,payload) VALUES(1,?)':'INSERT IGNORE INTO muldernav_state(id,payload) VALUES(1,?)');$statement->execute([json_encode(emptyState(),JSON_THROW_ON_ERROR)]);
    }
    public function read(): array {
        $row=$this->pdo->query('SELECT payload FROM muldernav_state WHERE id=1')->fetch();
        if (!$row) fail(503,'Rond eerst de installatie af.');
        return $this->decode($row['payload']);
    }
    private function decode(string $value): array {
        $state=json_decode($value,true,512,JSON_THROW_ON_ERROR);
        if (!is_array($state) || !is_array($state['users']??null) || !is_array($state['jobs']??null)) throw new \RuntimeException('Ongeldige opgeslagen gegevens.');
        $state['sessions']??=[]; $state['mobility']=array_replace(emptyMobility(),$state['mobility']??[]);
        $state['mobility']['catalog']=array_replace(catalog(),$state['mobility']['catalog']??[]);$state['mobility']['catalog']['checkoutAvailable']=false;
        return $state;
    }
    public function transaction(callable $change): mixed {
        $sqlite=$this->pdo->getAttribute(\PDO::ATTR_DRIVER_NAME)==='sqlite';
        $this->pdo->beginTransaction();
        try {
            $row=$this->pdo->query('SELECT payload FROM muldernav_state WHERE id=1'.($sqlite?'':' FOR UPDATE'))->fetch();
            if (!$row) fail(503,'Rond eerst de installatie af.');
            $state=$this->decode($row['payload']);$result=$change($state);
            $query=$this->pdo->prepare('UPDATE muldernav_state SET payload=? WHERE id=1');$query->execute([json_encode($state,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES)]);
            $this->pdo->commit();return $result;
        } catch (\Throwable $error) {if($this->pdo->inTransaction())$this->pdo->rollBack();throw $error;}
    }
}
