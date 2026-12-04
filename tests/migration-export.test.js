const {test}=require('node:test');const assert=require('node:assert/strict');
const {migrationExport}=require('../modules/migration-export');
test('a complete migration requires the actual administrator password and excludes sessions and recovery secrets',()=>{
 const admin={id:'a',role:'admin',salt:'old-salt',hash:'old-hash',recoveryUsed:'private-code'},users=new Map([[admin.id,admin]]),jobs=[{id:'j'}],mobility={profiles:{a:{settings:{professional:{type:'truck',avoid:['ferry']}}}},positions:[{coords:[5,52]}],sharing:{a:{enabledAt:1}}};
 const input={user:admin,body:{password:'correct-password',target:'https://nav.eetbijmulders.nl'},users,jobs,mobility,verifyPassword:value=>value==='correct-password',now:1};
 const denied=[{user:null},{user:{id:'b',role:'driver'}},{body:{...input.body,password:'wrong-password'}},{body:{...input.body,target:'https://other.example'}}];
 for(const change of denied)assert.equal(migrationExport({...input,...change}).status,403);
 const result=migrationExport(input);assert.equal(result.status,200);assert.equal(result.data.state.users[0].recoveryUsed,undefined);assert.equal(result.data.state.users[0].hash,'old-hash');assert.deepEqual(result.data.state.sessions,[]);assert.deepEqual(result.data.state.mobility.positions,[]);assert.equal(result.data.state.mobility.profiles.a.settings.professional.type,'truck');assert.equal(mobility.positions.length,1);result.data.state.jobs[0].id='changed';assert.equal(jobs[0].id,'j');
});
