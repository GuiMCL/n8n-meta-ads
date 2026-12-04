import http from 'node:http';
const port=Number(process.env.PORT||8080);
try{const origin=new URL(process.env.STUDIO_ORIGIN||'http://localhost:8088');const request=http.request({hostname:'127.0.0.1',port,path:'/healthz',headers:{host:origin.host},timeout:5000},response=>{response.resume();process.exit(response.statusCode===200?0:1)});request.on('timeout',()=>request.destroy());request.on('error',()=>process.exit(1));request.end();}catch{process.exit(1);}
