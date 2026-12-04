<?php
// Copy to config.php outside public_html and enter your own MySQL details.
return [
    'origin'=>'https://nav.eetbijmulders.nl',
    'database'=>['host'=>'localhost','port'=>3306,'name'=>'YOUR_DATABASE','user'=>'YOUR_USER','password'=>'YOUR_PASSWORD'],
    'valhalla_url'=>'https://valhalla1.openstreetmap.de',
    'overpass_url'=>'https://overpass.private.coffee/api/interpreter',
    'cache_directory'=>__DIR__.'/cache',
    'install_key'=>'REPLACE_WITH_A_RANDOM_PRIVATE_INSTALLATION_KEY',
    'development'=>false,
];
