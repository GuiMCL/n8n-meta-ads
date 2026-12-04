// Remote n8n owns its database. Read results over an authenticated webhook;
// never repeat provider calls to reconcile an operation.
export function resultWebhook(briefingUrl){
  const url=new URL(briefingUrl);
  url.pathname='/webhook/studio/ai-ads/status';
  url.search='';url.hash='';
  return url;
}

export async function syncRemoteResult({pool,config,fetchImpl=fetch}){
  if(!config.N8N_BRIEFING_WEBHOOK_URL||!config.N8N_WEBHOOK_SECRET)return false;
  const op=(await pool.query(`SELECT o.*,b.id AS briefing_operation_id
    FROM studio_operations o
    JOIN studio_operations b ON b.ad_id=o.ad_id AND b.operation='briefing'
    WHERE o.status IN ('ACCEPTED','RECONCILIATION_REQUIRED')
      AND o.dispatched_at IS NOT NULL AND o.ad_id IS NOT NULL
      AND o.dispatched_at>now()-interval '15 minutes'
      AND (o.error IS NULL OR o.error NOT LIKE 'n8n respondeu HTTP 4%')
      AND (o.result_checked_at IS NULL OR o.result_checked_at<now()-interval '10 seconds')
    ORDER BY o.result_checked_at NULLS FIRST,
      CASE WHEN o.status='ACCEPTED' THEN 0 ELSE 1 END,
      CASE o.operation WHEN 'activate' THEN 0 WHEN 'approve' THEN 1 ELSE 2 END,
      o.started_at DESC LIMIT 1`)).rows[0];
  if(!op)return false;
  await pool.query('UPDATE studio_operations SET result_checked_at=now() WHERE id=$1',[op.id]);
  const response=await fetchImpl(resultWebhook(config.N8N_BRIEFING_WEBHOOK_URL),{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
    headers:{'Content-Type':'application/json','x-ads-secret':config.N8N_WEBHOOK_SECRET},
    body:JSON.stringify({id:op.ad_id,client_request_id:op.briefing_operation_id}),
  });
  if(response.status===404)return false; // Result workflow not installed yet.
  if(!response.ok)throw Error('Remote result unavailable');
  const payload=await response.json();
  const row=Array.isArray(payload)?payload[0]:payload;
  if(!row?.id)return false;
  if(row.id!==op.ad_id||row.briefing?.client_request_id!==op.briefing_operation_id
    ||row.briefing?.projectId!==op.project_id||row.briefing?.brandId!==op.brand_id
    ||!['DRAFT','PUBLISHING','READY_PAUSED','ACTIVE'].includes(row.status)
    ||typeof row.nome!=='string'||!row.copy||typeof row.copy!=='object'||Array.isArray(row.copy)){
    throw Error('Remote result does not match operation');
  }
  // Preserve local editorial changes to an existing draft. On later stages,
  // refresh status/Meta IDs without replacing the reviewed copy or media.
  await pool.query(`INSERT INTO ai_ads
    (id,nome,briefing,copy,image_b64,video_url,status,meta_campaign_id,meta_adset_id,meta_ad_id,latest_insights)
    VALUES($1,$2,$3::jsonb,$4::jsonb,$5,$6,$7,$8,$9,$10,$11::jsonb)
    ON CONFLICT(id) DO UPDATE SET status=excluded.status,
      updated_at=CASE WHEN ai_ads.status<>excluded.status THEN now() ELSE ai_ads.updated_at END,
      meta_campaign_id=COALESCE(excluded.meta_campaign_id,ai_ads.meta_campaign_id),
      meta_adset_id=COALESCE(excluded.meta_adset_id,ai_ads.meta_adset_id),
      meta_ad_id=COALESCE(excluded.meta_ad_id,ai_ads.meta_ad_id),
      latest_insights=COALESCE(excluded.latest_insights,ai_ads.latest_insights)
    WHERE ai_ads.status NOT IN ('ACTIVE') AND
      (ai_ads.status<>'READY_PAUSED' OR excluded.status IN ('READY_PAUSED','ACTIVE'))`,
    [row.id,row.nome,row.briefing,row.copy,row.image_b64||null,row.video_url||null,
      row.status,row.meta_campaign_id||null,row.meta_adset_id||null,row.meta_ad_id||null,row.latest_insights||null]);
  return true;
}
