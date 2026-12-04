import {readFile} from 'node:fs/promises';
export async function migrateStudio(pool){
 const client=await pool.connect();
 try{await client.query('BEGIN');await client.query('SELECT pg_advisory_xact_lock(482718351)');for(const p of ['../ai_ads_schema.sql','./migrations/001_studio.sql'])await client.query(await readFile(new URL(p,import.meta.url),'utf8'));await client.query('COMMIT');}
 catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
}
