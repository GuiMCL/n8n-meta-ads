// External JS runner from the same pinned n8n installation. The supervisor owns
// the shared broker secret; the unprivileged runner receives only a grant token.
export async function runnerEnvironment(authToken, fetchImpl = fetch) {
 const response = await fetchImpl('http://127.0.0.1:5679/runners/auth', {
  method:'POST', headers:{'content-type':'application/json'},
  body:JSON.stringify({token:authToken}), signal:AbortSignal.timeout(3000),
 });
 if(!response.ok)throw Error('Task runner authentication failed.');
 const {data}=await response.json();
 if(typeof data?.token!=='string'||!data.token)throw Error('Task runner grant missing.');
 return {
  PATH:'/usr/local/bin:/usr/bin:/bin',HOME:'/tmp/studio-runner',NODE_ENV:'production',
  N8N_RUNNERS_TASK_BROKER_URI:'http://127.0.0.1:5679',N8N_RUNNERS_GRANT_TOKEN:data.token,
  N8N_RUNNERS_TASK_TIMEOUT:'300',N8N_RUNNERS_AUTO_SHUTDOWN_TIMEOUT:'0',
  N8N_RUNNERS_HEALTH_CHECK_SERVER_ENABLED:'true',GENERIC_TIMEZONE:'America/Sao_Paulo',
 };
}
