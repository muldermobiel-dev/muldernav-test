'use strict';
const {writeFileSync}=require('node:fs');
const policy=require('../public/assets/routing-policy');
writeFileSync(require('node:path').join(__dirname,'../hosting/private/routing-restrictions.json'),JSON.stringify({revision:policy.revision,restrictions:policy.restrictions},null,2)+'\n');
