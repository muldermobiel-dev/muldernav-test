<?php
declare(strict_types=1);
namespace MulderNav;

final class Passwords {
    public static function hash(string $password): string {return password_hash($password,defined('PASSWORD_ARGON2ID')?PASSWORD_ARGON2ID:PASSWORD_DEFAULT);}
    public static function verify(string $password,array $user): bool {
        if(isset($user['passwordHash']))return password_verify($password,$user['passwordHash']);
        // Node crypto.scryptSync defaults: N=16384, r=8, p=1, key length 64.
        // The original salt is the 32-character hex string, not hex-decoded bytes.
        if(!function_exists('sodium_crypto_pwhash_scryptsalsa208sha256')||strlen($user['salt']??'')!==32||!preg_match('/^[a-f0-9]{128}$/D',$user['hash']??''))return false;
        return hash_equals($user['hash'],bin2hex(sodium_crypto_pwhash_scryptsalsa208sha256(64,$password,$user['salt'],524288,16777216)));
    }
}
