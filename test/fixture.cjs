const {normalize} = require('../desktop/model.cjs');
const aliases=['demo-small','demo-small-2','demo-a100','demo-large'];
const config=normalize({servers:aliases,columns:[{id:'pair',name:'双卡服务器',members:aliases.slice(0,2)},{id:'a100',name:'A100 工作站',members:[aliases[2]]},{id:'large',name:'独立服务器',members:[aliases[3]]}]});
const servers=aliases.map((alias,i)=>({alias,status:'online',hostname:'demo-linux',cpu_percent:35, cpu_count:i>1?112:32,cpu_cores:Array.from({length:i>1?112:32},(_,id)=>({id,percent:id===5?null:id%101})),load:[2,3,4],memory_total:128*1073741824,memory_used:32*1073741824,memory_percent:25,updated:Date.now(),history:[{cpu:5,gpu:10},{cpu:45,gpu:50}],gpus:Array.from({length:i>1?8:2},(_,n)=>({index:String(n),uuid:`${alias}-${n}`,name:i===2?'NVIDIA A100 80GB PCIe':'NVIDIA GeForce RTX 4090',util:50,used:12000,total:i===2?81920:24576,temp:55,power:200})),processes:[{uuid:`${alias}-0`,pid:'123',user:'demo',name:'/usr/bin/python3',memory:12000}]}));
servers.find(server => server.alias === 'demo-small-2').cpu_cores = [];
const large = servers.find(server => server.alias === 'demo-large');
large.storage = [
  {mount:'/',group:'system',total:512*2**30,used:256*2**30},
  {mount:'/boot/efi',group:'system',total:512*2**20,used:0},
  ...[3,0.5,2,3.5,1.25,4,null].map((used,i)=>({
    mount:i===6?'/srv/minio/disk1':`/data${i+1}`,group:'data',total:used===null?null:4*2**40,used:used===null?null:used*2**40
  }))
];
const lightSamples = large.gpus;
for (const index of [8, 9]) lightSamples.push({...lightSamples[3], index: String(index), uuid: `${large.alias}-${index}`});
Object.assign(lightSamples[0], {util: 0, used: 0, total: 24564});
Object.assign(lightSamples[1], {util: 100, used: 24576});
Object.assign(lightSamples[2], {util: null, used: null});
module.exports={config,servers};
