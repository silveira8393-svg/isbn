import { binding } from './magazordPrice.js';
import { configuredDeposit } from './magazordStock.js';
import { mediaReuseEnabled } from './magazordMediaReuse.js';
import { seoRuntimeAllowed, SeoError } from './magazordSeoAuthorization.js';
import { createSeoStore } from './magazordSeoStore.js';
import { prepareBibliographicCharacteristics } from '../shared/magazordBibliographicCharacteristics.js';
import { historicalAuthorTarget } from '../shared/magazordAuthorBibliography.js';
import { assertCommercialReview, hasBibliography, type CommercialReview } from '../shared/magazordCommercialFlow.js';
import { priceUuid } from '../shared/magazordPrice.js';
import { priceDatabase } from './magazordPriceStore.js';
import { serviceHeaders } from './spapi/supabaseHeaders.js';
import { readLimitedJson } from './amazonAuthorization.js';

/** Read-only, called only after the registration handler's authentication/store/host gates. */
export async function commercialPreflight(review: CommercialReview, env: NodeJS.ProcessEnv, fetcher: typeof fetch,
  store: string, read: (path: string) => Promise<any>, origin: string) {
  assertCommercialReview(review);
  if (!seoRuntimeAllowed(env, origin) || !mediaReuseEnabled(env, store)) throw new SeoError('commercial_environment_disabled',403);
  const config = binding(env, store); configuredDeposit(env,store);
  if (config.channelId !== review.input.channelId || config.tableId !== 1 || !priceUuid(env.MAGAZORD_HOMOLOGATION_PRICE_OPERATION_ID))
    throw new SeoError('commercial_price_disabled',423);
  const database=priceDatabase(env,fetcher); // Also validates the service URL/key without exposing them.
  const tables=['magazord_registration_jobs','magazord_price_jobs','magazord_stock_jobs','magazord_media_jobs',
    ...(hasBibliography(review)?['magazord_author_bibliography','magazord_author_jobs','magazord_author_diagnostic_events']:[])];
  await database('magazord_price_jobs','GET',{select:'id',limit:'0'});
  await Promise.all(tables.filter(table=>table!=='magazord_price_jobs').map(async table=>{
    const url=new URL('/rest/v1/'+table,env.SUPABASE_URL || env.VITE_SUPABASE_URL);
    url.search=new URLSearchParams({select:'*',limit:'0'}).toString();
    const signal=AbortSignal.timeout(3000);
    const response=await fetcher(url,{method:'GET',redirect:'error',credentials:'omit',cache:'no-store',signal,headers:serviceHeaders(env.SUPABASE_SERVICE_ROLE_KEY!)});
    if(!response.ok || !/^application\/json(?:;|$)/i.test(response.headers.get('content-type') || '')) {
      void response.body?.cancel();throw new SeoError('commercial_journal_unavailable',503);
    }
    if(!Array.isArray(await readLimitedJson(response.body,4096,signal)))throw new SeoError('commercial_journal_unavailable',503);
  }));
  const table = await read('/v2/site/tabelaPreco?'+new URLSearchParams({id:'1',limit:'100',page:'1'}));
  if (!Array.isArray(table?.items) || table.items.length !== 1 || table.total !== 1 || table.page !== 1 || table.limit !== 100
    || table.has_more !== false || table.items[0]?.id !== 1 || table.items[0]?.ativa !== true) throw new SeoError('invalid_price_table',409);
  if (hasBibliography(review)) {
    if (historicalAuthorTarget(review.input.parentCode,review.input.childCode)) throw new SeoError('historical_author_blocked',403);
    // Official categorias filter works before a parent exists. Missing category evidence fails closed.
    const catalog = await read('/v2/site/caracteristica?'+new URLSearchParams({categorias:String(review.input.categoryId),limit:'100',page:'1'}));
    if (!Array.isArray(catalog?.items) || catalog.items.length > 100 || catalog.page !== 1 || catalog.limit !== 100 || catalog.has_more !== false
      || catalog.total !== catalog.items.length || catalog.total_pages !== (catalog.items.length ? 1 : 0) && !(catalog.items.length===0&&catalog.total_pages===1))
      throw new SeoError('commercial_category_inconclusive',409);
    // Presence in this complete category-filtered catalog proves applicability; an explicitly supplied list must also agree.
    try { prepareBibliographicCharacteristics({parentCode:review.input.parentCode,childCode:review.input.childCode,
      values:review.bibliography.bibliographic_values!,categoryId:review.input.categoryId,
      catalogResponse:{status:'success',data:catalog},productResponse:{status:'success',data:[]}}); }
    catch { throw new SeoError('commercial_category_incompatible',409); }
  }
  if (review.seo.kind === 'text') {
    const policy = await createSeoStore(env,fetcher).policy({store_id:store,channel_id:config.channelId});
    if (!policy?.enabled) throw new SeoError('seo_write_disabled',423);
  }
}
