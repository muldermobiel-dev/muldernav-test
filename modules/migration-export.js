'use strict';
const TARGET='https://nav.eetbijmulders.nl';
function migrationExport({user,body,users,jobs,mobility,verifyPassword,now=Date.now()}){
  if(!user||user.role!=='admin')return {status:403,data:{error:'Alleen de beheerder kan een verhuiskopie maken.'}};
  if(body.target!==TARGET||typeof body.password!=='string'||body.password.length<10||body.password.length>1024||!verifyPassword(body.password,user))return {status:403,data:{error:'Controleer je wachtwoord en het doeldomein.'}};
  const accounts=[...users.values()].map(({recoveryUsed,...account})=>account);
  return {status:200,data:{format:'muldernav-migration',version:1,createdAt:now,target:TARGET,state:structuredClone({users:accounts,jobs,sessions:[],mobility:{...mobility,positions:[],sharing:{}}})}};
}
module.exports={migrationExport};
