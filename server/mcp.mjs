// MCP endpoint (POST /mcp): JSON-RPC 2.0 over "streamable HTTP" with plain JSON
// responses. Two faces on one address: without a key, the open tools of mcp-public.mjs (read the
// catalogue, submit an app, follow it); with the admin or an agent key, the administration below
// (ported from the old Supabase mcp-key function, minus users, roles and comments) plus the
// open tools that have no admin counterpart.
import { POINT_ID } from './curriculum.mjs';
import { editMarkdown } from './markdown.mjs';
import { IMAGE_HINT } from './guide.mjs';
import { validate, ValidationError, SOURCE_URL } from './validate.mjs';
import { APP_STATUSES, IDEA_STATUSES } from './store.mjs';
import { createPublicTools, PUBLIC_INSTRUCTIONS, PAGING_HINT, APP_REF_HINT, pagingFields, pageOf, page } from './mcp-public.mjs';

const PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];

const uuid = { type: 'string', format: 'uuid' };
const CATEGORY_HINT =
  'Appens kategorier. Ange exakt en av varje typ: subject (ämne), age (årskurs) och app_type (typ), ' +
  'gärna även device. Hämta id:n med list_categories. Utan rätt kategorier syns inte appen i startsidans filter.';

const obj = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const RO = { readOnlyHint: true, openWorldHint: false };
const RW = { readOnlyHint: false, openWorldHint: false };
const DESTRUCTIVE = { readOnlyHint: false, destructiveHint: true, openWorldHint: false };

const defined = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
/** Who an admin call is, as kept with an approval: the key and the client, e.g. "admin-nyckeln (MCP, claude-code)". */
const approver = (ctx) => (ctx?.actor ? `${ctx.actor} (MCP${ctx.client ? `, ${ctx.client}` : ''})` : null);

export function createTools({ store, images, checkApp, journey, curriculum, checkCurriculumNow, indexNow }) {
  // setting submitter_by_owner: { "<github account>": "<e-mail>" } – the maker of apps whose source lives there
  const ownerEmail = (sourceUrl) => {
    const owner = /^https:\/\/github\.com\/([^/]+)\//i.exec(sourceUrl || '')?.[1]?.toLowerCase();
    const map = store.getSetting('submitter_by_owner');
    if (!owner || !map || typeof map !== 'object') return null;
    const hit = Object.entries(map).find(([k]) => k.toLowerCase() === owner)?.[1];
    return typeof hit === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(hit) ? hit : null;
  };
  const appRefId = { ...uuid, description: APP_REF_HINT };
  const tools = [
    {
      name: 'platform_stats',
      title: 'Plattformsöversikt',
      description: 'Nyckeltal: antal appar per status, idéer, resurser, röster och klick.',
      inputSchema: obj({}),
      annotations: { ...RO, idempotentHint: true },
      handler: () => store.platformStats(),
    },
    {
      name: 'app_analytics',
      title: 'Apparnas öppningsstatistik',
      description:
        'Appöppningar för 7, 30 eller 90 UTC-kalenderdagar, daglig utveckling och upp till 100 appar sorterade efter öppningar. ' +
        'Öppningar är inte unika besökare. Äldre klick ingår bara i total_opens; tidsserien börjar 18 november 2026.',
      inputSchema: obj({ days: { type: 'integer', enum: [7, 30, 90], default: 7, description: 'Antal UTC-kalenderdagar inklusive idag.' } }),
      annotations: { ...RO, idempotentHint: true },
      handler: ({ days }) => store.appAnalytics(days),
    },
    {
      name: 'play_overview',
      title: 'Spelsiffror för alla appar',
      description:
        'Kodsnuttens siffror för alla publicerade appar i ett svar – använd det i stället för app_stats app för app. ' +
        'En rad per app med minst min_starts starter, mest spelad först: starter, minuter per besök, påbörjade och klara omgångar, snittresultat, ' +
        'hur många besök som slutade på nivå 1 och flags. Överst det en genomgång letar efter, uträknat över alla appar: ' +
        'stops_early (fastnar tidigt), too_easy (för lätt) och longest_played (där barnen stannar längst); rules säger hur de räknas. ' +
        'listed, reporting och silent säger hur många appar som alls rapporterar. En apps nivåer och dagar: app_stats.',
      inputSchema: obj({
        days: { type: 'integer', enum: [7, 30, 90], default: 30, description: 'Antal dagar bakåt, inklusive idag.' },
        min_starts: { type: 'integer', minimum: 0, maximum: 1000, default: 5, description: 'Appar med färre starter får ingen rad (de räknas i under_min_starts).' },
        limit: { type: 'integer', minimum: 1, maximum: 500, default: 100, description: 'Högst så många rader; more säger hur många som inte fick plats.' },
      }),
      annotations: { ...RO, idempotentHint: true },
      handler: ({ days = 30, min_starts = 5, limit = 100 }) => store.playOverview({ days, minStarts: min_starts, limit }),
    },
    {
      name: 'list_submissions',
      title: 'Lista inskickade tips',
      description:
        'Appar som besökare eller deras agenter skickat in och som väntar på granskning (status pending), äldst först, med tipsarens e-post, ' +
        'om adressen är bekräftad, tipsarens meddelande och mail (utfallet av bekräftelse- och publiceringsmejlet: ' +
        'status sent, not_configured eller failed med reason och tid) och check (den automatiska kontrollen mot byggguiden: passed, failed, warnings; ' +
        'kör om den med check_app och appens id). Godkänn med update_app (status approved) efter att ha provat appen – ' +
        'och bara när email_confirmed är true: en obekräftad adress betyder att föräldern inte har klickat på länken i mejlet än.',
      inputSchema: obj({ limit: { type: 'integer', minimum: 1, maximum: 200, default: 50 } }),
      annotations: RO,
      handler: ({ limit }) => store.listAdminApps({ status: 'pending', limit: 1000 })
        .sort((a, b) => a.created_at.localeCompare(b.created_at)).slice(0, limit),
    },
    {
      name: 'list_changes',
      title: 'Lista ändringar som väntar',
      description:
        'Ändringar som skaparna föreslagit för publicerade appar (text, kategorier, Lgr22, kortbild), äldst först, med den publicerade versionen bredvid. ' +
        'Den publicerade versionen ligger kvar tills ändringen godkänns med review_change.',
      inputSchema: obj({}),
      annotations: RO,
      handler: () => store.listChanges(),
    },
    {
      name: 'review_change',
      title: 'Godkänn eller avslå en ändring',
      description: 'approve true: ändringen ersätter den publicerade versionen. approve false: ändringen kastas och reason visas för skaparens agent i app_status.',
      inputSchema: obj({ id: uuid, approve: { type: 'boolean' }, reason: { type: 'string', maxLength: 500 } }, ['id', 'approve']),
      annotations: RW,
      handler: ({ id, approve, reason }, ctx) => {
        if (!approve && !reason) return fail('Ange reason när en ändring avslås: skaparens agent behöver veta vad som ska rättas.');
        return store.reviewChange(id, approve, reason, approver(ctx)) ?? fail('Ingen ändring väntar för den appen.');
      },
    },
    {
      name: 'resend_mail',
      title: 'Skicka mejl till tipsaren igen',
      description:
        'Skicka bekräftelsemejlet (kind confirm, bara om adressen inte är bekräftad) eller publiceringsmejlet ' +
        '(kind published, bara för publicerade appar med bekräftad adress) till tipsaren igen. Returnerar utfallet och appen.',
      inputSchema: obj({ id: uuid, kind: { type: 'string', enum: ['confirm', 'published'] } }, ['id', 'kind']),
      annotations: RW,
      handler: async ({ id, kind }) => {
        const out = await store.resendMail(id, kind);
        if (!out) return fail('Appen hittades inte.');
        if (out.error) return fail(`Mejlet kan inte skickas: ${out.error}`);
        return out;
      },
    },
    {
      name: 'list_apps',
      title: 'Lista appar',
      description: `Lista appar på skolappar, med filter på status, sökord och sortering. ${PAGING_HINT}`,
      inputSchema: obj({
        status: { type: 'string', enum: APP_STATUSES },
        search: { type: 'string', minLength: 1, description: 'Fritext i titel/beskrivning/url.' },
        ...pagingFields(25),
        order_by: { type: 'string', enum: ['created_at', 'upvotes_count', 'clicks_count', 'title'], default: 'created_at' },
      }),
      annotations: RO,
      handler: ({ status, search, order_by, ...rest }) => {
        const { offset, limit, note } = pageOf(rest, 25, fail);
        const total = store.countAdminApps({ status, search });
        return page(store.listAdminApps({ status, search, order_by, limit, offset }), { total, offset, limit, note });
      },
    },
    {
      name: 'get_app',
      title: 'Hämta app',
      description: 'Hämta en app med kategorier (alla statusar, inklusive tipsarens uppgifter).',
      inputSchema: obj({ id: appRefId }, ['id']),
      annotations: RO,
      handler: ({ id }) => store.getApp(id, { admin: true }) ?? fail('Appen hittades inte.'),
    },
    {
      name: 'create_app',
      title: 'Skapa app',
      description: 'Lägg till en ny app i galleriet (publiceras direkt som approved om inte status anges), valfritt med kategorier. En listad app som ligger på Shipholm (<namn>.shipholm.dev) får adressen <namn>.skolappar.org direkt; svaret har då address: {url, changed, note}. ' +
        'Ange alltid source_url när koden ligger i ett repo, och skaparens e-post (submitter_email) – utan den får skaparen varken veckobrev, rapporter eller besked. ' +
        'Saknas e-posten tas den från inställningen submitter_by_owner (GitHub-kontot i source_url → e-post); utan båda säger svaret det i email_note.',
      inputSchema: obj({
        title: { type: 'string', minLength: 2, maxLength: 120 },
        description: { type: 'string', minLength: 5, maxLength: 500 },
        url: { type: 'string', format: 'uri', maxLength: 2048 },
        long_description: { type: 'string', maxLength: 10000 },
        image_url: { type: 'string', format: 'uri', maxLength: 2048, description: `${IMAGE_HINT} Bilden laddas ner och sparas lokalt.` },
        source_url: { ...SOURCE_URL, description: 'Länk till appens källkod (https, t.ex. GitHub-repot den byggs från). Ange den alltid när koden ligger i ett repo: den visas på appens sida och ger skaparens e-post ur submitter_by_owner.' },
        creator_name: { type: 'string', maxLength: 120, description: 'Namnet som visas som skapare.' },
        submitter_email: { type: 'string', format: 'email', maxLength: 254, description: 'Skaparens e-postadress (för veckobrev, uppföljningar, rapporter). Räknas som bekräftad. Inget mejl skickas.' },
        status: { type: 'string', enum: APP_STATUSES, default: 'approved' },
        category_ids: { type: 'array', items: uuid, maxItems: 20, description: CATEGORY_HINT },
        curriculum_ids: { type: 'array', items: { type: 'string', pattern: POINT_ID }, maxItems: 8, description: 'Appens koppling till Lgr22: id för de punkter i det centrala innehållet som appen tränar (get_curriculum).' },
      }, ['title', 'description', 'url']),
      annotations: RW,
      handler: async ({ category_ids, curriculum_ids, image_url, submitter_email, ...fields }, ctx) => {
        // checked before anything is created, so a wrong point does not leave half an app behind
        const unknown = curriculum_ids?.length ? (curriculum?.sort(curriculum_ids).unknown || []) : [];
        if (unknown.length) return fail(`Okända punkter i Lgr22: ${unknown.join(', ')}. Hämta id med get_curriculum. Ingen app skapades.`);
        const result = store.createApp(fields, category_ids, approver(ctx));
        if (curriculum_ids?.length) {
          store.setCurriculum(result.app.id, curriculum_ids);
          result.app = store.getApp(result.app.id, { admin: true });
        }
        if (image_url) {
          const { url } = await images.download(image_url);
          result.app = store.updateApp(result.app.id, { image_url: url }).app;
        }
        // the maker's address: given, or the one set for the GitHub account the source lives in
        const email = submitter_email || ownerEmail(fields.source_url);
        if (email) result.app = store.updateApp(result.app.id, { submitter_email: email }).app;
        else result.email_note = fields.source_url
          ? 'Appen har ingen skapar-e-post: ange submitter_email med update_app, annars får skaparen inga veckobrev, rapporter eller besked.'
          : 'Appen har varken källa eller skapar-e-post: ange source_url (repot koden ligger i) och/eller submitter_email med update_app, annars får skaparen inga veckobrev, rapporter eller besked.';
        // listed at once (the default): an app on Shipholm gets its skolappar address now, as at an approval
        const address = await store.syncAddress(result.app.id);
        return address?.changed || address?.note ? { ...result, app: store.getApp(result.app.id, { admin: true }), address } : result;
      },
    },
    {
      name: 'update_app',
      title: 'Uppdatera app',
      description:
        'Uppdatera en app: innehåll, status (approved = godkänn, rejected = avslå, featured = utvald, delisted = avlista, ' +
        'needs_work = behöver förbättras – hellre request_improvements), ' +
        'utvald-flagga och kategorier. När ett tips godkänns för första gången får tipsaren (om e-posten är bekräftad) ett mejl. ' +
        'En app som ligger på Shipholm (<namn>.shipholm.dev) får adressen <namn>.skolappar.org när den godkänns och lämnar tillbaka den när den avlistas; ' +
        'svaret har då address: {url, changed, note}. note säger varför en adress inte kunde ges. ' +
        'När appen blir publicerad (approved/featured från en annan status) sparas approved_at och approved_by (vilken nyckel och klient).',
      inputSchema: obj({
        id: appRefId,
        title: { type: 'string', minLength: 2, maxLength: 120 },
        description: { type: 'string', minLength: 5, maxLength: 500 },
        long_description: { type: 'string', maxLength: 10000 },
        url: { type: 'string', format: 'uri', maxLength: 2048 },
        image_url: { type: 'string', maxLength: 2048, description: 'Lokal bild (/images/…) eller extern URL. Använd set_app_image för att ladda ner en bild.' },
        source_url: { ...SOURCE_URL, type: ['string', 'null'], description: 'Länk till appens källkod (https, t.ex. ett publikt GitHub-repo). null tar bort länken.' },
        creator_name: { type: 'string', maxLength: 120 },
        submitter_email: { type: 'string', format: 'email', maxLength: 254, description: 'Skaparens e-postadress (för veckobrev, uppföljningar, rapporter). Satt av admin räknas den som bekräftad. Inget mejl skickas.' },
        status: { type: 'string', enum: APP_STATUSES },
        is_featured: { type: 'boolean' },
        delist_reason: { type: 'string', maxLength: 500 },
        category_ids: { type: 'array', items: uuid, maxItems: 20, description: `Ersätter appens samtliga kategorier. ${CATEGORY_HINT}` },
        curriculum_ids: { type: 'array', items: { type: 'string', pattern: POINT_ID }, maxItems: 8, description: 'Ersätter appens koppling till Lgr22: id för de punkter i det centrala innehållet som appen tränar (get_curriculum). Tom lista tar bort kopplingen.' },
      }, ['id']),
      annotations: RW,
      handler: async ({ id, category_ids, curriculum_ids, ...fields }, ctx) => {
        if (curriculum_ids) {
          if (!store.getApp(id, { admin: true })) return fail('Appen hittades inte.');
          const unknown = store.setCurriculum(id, curriculum_ids);
          if (unknown.length) return fail(`Okända punkter i Lgr22: ${unknown.join(', ')}. Hämta id med get_curriculum.`);
          if (!Object.keys(defined(fields)).length && !category_ids) return { app: store.getApp(id, { admin: true }) };
        }
        if (fields.image_url && !fields.image_url.startsWith('/images/') && !/^https?:\/\//.test(fields.image_url)) {
          return fail('image_url måste vara en http(s)-URL eller /images/…');
        }
        const result = store.updateApp(id, defined(fields), category_ids, approver(ctx));
        if (!result) return fail('Appen hittades inte.');
        // a source given later still finds the maker's address, when the app has none
        if (fields.source_url && !fields.submitter_email && !result.app.submitter_email) {
          const email = ownerEmail(fields.source_url);
          if (email) result.app = store.updateApp(id, { submitter_email: email }).app;
        }
        // listed or no longer listed: an app on Shipholm gets, or gives back, its skolappar address
        const address = fields.status ? await store.syncAddress(id) : null;
        return address?.changed || address?.note ? { ...result, app: store.getApp(id, { admin: true }), address } : result;
      },
    },
    {
      name: 'set_app_image',
      title: 'Sätt appens bild från URL',
      description: `Laddar ner en bild (png, jpg, gif, webp, avif, svg; max 10 MB) och sätter den som appens bild. ${IMAGE_HINT}`,
      inputSchema: obj({ id: appRefId, image_url: { type: 'string', format: 'uri', maxLength: 2048 } }, ['id', 'image_url']),
      annotations: { ...RW, openWorldHint: true },
      handler: async ({ id, image_url }) => {
        if (!store.getApp(id, { admin: true })) return fail('Appen hittades inte.');
        const { url } = await images.download(image_url);
        return store.updateApp(id, { image_url: url });
      },
    },
    {
      name: 'request_improvements',
      title: 'Be om förbättringar',
      description:
        'Granskning: appen är nästan där men brister i något skaparens agent kan rätta (Kottens hörn, för svår nivå 1, text som inte går att läsa, ' +
        'trasig knapp, inget ljud av, saknad kortbild …). Appen får status needs_work och syns inte i katalogen; en publicerad app tas ur katalogen. ' +
        'reason är det skaparens agent läser i app_status, check_app och my_apps, och skaparen får det i ett mejl (bekräftad adress): ' +
        'skriv konkret vad som ska bli bättre och var, i punkter, på svenska, vänligt. När agenten har rättat och anropat update_my_app ' +
        'ligger appen bland de väntande igen, med "Förbättrad efter granskningen: …" som reason. Avslå (rejected) bara det som inte hör hemma i katalogen alls.',
      inputSchema: obj({ id: appRefId, reason: { type: 'string', minLength: 10, maxLength: 500 } }, ['id', 'reason']),
      annotations: RW,
      handler: async ({ id, reason }) => {
        const app = store.getApp(id, { admin: true }) ?? fail('Appen hittades inte.');
        const out = store.updateApp(id, { status: 'needs_work', delist_reason: reason.trim() });
        // a listed app on Shipholm gives its skolappar address back, as when it is delisted
        const address = app.status === 'approved' || app.status === 'featured' ? await store.syncAddress(id) : undefined;
        return { ...store.appStatus(id), ...(address ? { address } : {}), mail: out.app.submitter_email && out.app.email_confirmed ? 'skickas' : 'ingen bekräftad adress – inget mejl' };
      },
    },
    {
      name: 'delete_app',
      title: 'Ta bort app',
      description: "Radera en app permanent. Överväg status 'delisted' eller 'rejected' istället för att bevara historik.",
      inputSchema: obj({ id: uuid }, ['id']),
      annotations: DESTRUCTIVE,
      handler: async ({ id }) => {
        await store.releaseAddress(id);
        return store.deleteApp(id) ? { deleted: id } : fail('Appen hittades inte.');
      },
    },
    {
      name: 'list_ideas',
      title: 'Lista app-idéer',
      description: 'Lista idéer från besökare med status open/claimed/built.',
      inputSchema: obj({
        status: { type: 'string', enum: IDEA_STATUSES },
        search: { type: 'string', minLength: 1 },
        limit: { type: 'integer', minimum: 1, maximum: 200, default: 25 },
      }),
      annotations: RO,
      handler: ({ status, search, limit }) => store.listIdeas({ status, search, limit, admin: true }),
    },
    {
      name: 'get_idea',
      title: 'Hämta app-idé',
      description: 'Hämta alla detaljer om en enskild app-idé.',
      inputSchema: obj({ id: uuid }, ['id']),
      annotations: RO,
      handler: ({ id }) => store.getIdea(id, { admin: true }) ?? fail('Idén hittades inte.'),
    },
    {
      name: 'create_idea',
      title: 'Skapa app-idé',
      description: 'Lägg till en ny app-idé i listan.',
      inputSchema: obj({
        title: { type: 'string', minLength: 2, maxLength: 120 },
        description: { type: 'string', minLength: 5, maxLength: 5000 },
        target_age: { type: 'string', maxLength: 60 },
        target_subject: { type: 'string', maxLength: 60 },
        creator_name: { type: 'string', maxLength: 120 },
        status: { type: 'string', enum: IDEA_STATUSES },
      }, ['title', 'description']),
      annotations: RW,
      handler: (input) => store.createIdea(input),
    },
    {
      name: 'update_idea',
      title: 'Uppdatera app-idé',
      description: 'Redigera en idé eller ändra dess status (open, claimed, built). built_app_id länkar till den byggda appen.',
      inputSchema: obj({
        id: uuid,
        title: { type: 'string', minLength: 2, maxLength: 120 },
        description: { type: 'string', minLength: 5, maxLength: 5000 },
        target_age: { type: 'string', maxLength: 60 },
        target_subject: { type: 'string', maxLength: 60 },
        status: { type: 'string', enum: IDEA_STATUSES },
        claimer_name: { type: 'string', maxLength: 120, description: 'Vem som bygger idén (visas på sajten).' },
        built_app_id: uuid,
      }, ['id']),
      annotations: RW,
      handler: ({ id, ...fields }) => {
        const patch = defined(fields);
        if (!Object.keys(patch).length) return fail('Inget att uppdatera.');
        return store.updateIdea(id, patch) ?? fail('Idén hittades inte.');
      },
    },
    {
      name: 'claim_idea',
      title: 'Ta an eller släpp app-idé',
      description: 'Markera en idé som påbörjad (claimed) av någon, eller släpp den tillbaka som öppen.',
      inputSchema: obj({
        id: uuid,
        name: { type: 'string', maxLength: 120, description: 'Namnet som visas som byggare.' },
        release: { type: 'boolean', description: 'Sätt true för att släppa idén som öppen igen.' },
      }, ['id']),
      annotations: RW,
      handler: ({ id, name, release }) => {
        const patch = release
          ? { status: 'open' }
          : { status: 'claimed', claimer_name: name ?? null, claimed_at: new Date().toISOString() };
        return store.updateIdea(id, patch) ?? fail('Idén hittades inte.');
      },
    },
    {
      name: 'delete_idea',
      title: 'Ta bort app-idé',
      description: 'Radera en app-idé permanent.',
      inputSchema: obj({ id: uuid }, ['id']),
      annotations: DESTRUCTIVE,
      handler: ({ id }) => (store.deleteIdea(id) ? { deleted: id } : fail('Idén hittades inte.')),
    },
    {
      name: 'list_resources',
      title: 'Lista resurser',
      description: 'Lista kunskapsartiklar (resurser), inklusive opublicerade.',
      inputSchema: obj({
        category: { type: 'string', minLength: 1 },
        include_unpublished: { type: 'boolean', default: true },
        with_content: { type: 'boolean', default: false },
        limit: { type: 'integer', minimum: 1, maximum: 200, default: 50 },
      }),
      annotations: RO,
      handler: ({ category, include_unpublished, with_content, limit }) =>
        store.listResources({ category, publishedOnly: !include_unpublished, withContent: with_content, limit }),
    },
    {
      name: 'upsert_resource',
      title: 'Skapa eller uppdatera resurs',
      description: 'Skapa en ny kunskapsartikel, eller uppdatera en befintlig när id anges. Innehållet är Markdown.',
      inputSchema: obj({
        id: { ...uuid, description: 'Utelämna för att skapa en ny resurs.' },
        title: { type: 'string', minLength: 2, maxLength: 160 },
        slug: { type: 'string', pattern: '^[a-z0-9-]+$', maxLength: 160 },
        excerpt: { type: 'string', maxLength: 400 },
        content: { type: 'string', maxLength: 100000 },
        category: { type: 'string', minLength: 1, maxLength: 60 },
        icon: { type: 'string', maxLength: 60 },
        sort_order: { type: 'integer', minimum: 0, maximum: 9999 },
        is_published: { type: 'boolean' },
      }),
      annotations: RW,
      handler: ({ id, ...fields }) => {
        const patch = defined(fields);
        if (id) {
          if (!Object.keys(patch).length) return fail('Inget att uppdatera.');
          return store.updateResource(id, patch) ?? fail('Resursen hittades inte.');
        }
        if (!patch.title || !patch.slug || !patch.content || !patch.category) {
          return fail('title, slug, content och category krävs för en ny resurs.');
        }
        return store.createResource(patch);
      },
    },
    {
      name: 'get_resource',
      title: 'Läs resurs',
      description: 'En kunskapsartikel med hela innehållet (Markdown), även opublicerad. Ange id eller slug. Läs den innan du ändrar delar av den med edit_resource.',
      inputSchema: obj({ id: { ...uuid, description: 'Resursens id – eller dess slug eller adress.' }, slug: { type: 'string', pattern: '^[a-z0-9-]+$', maxLength: 160 } }),
      annotations: RO,
      handler: ({ id, slug }) => {
        const r = id ? store.getResource(id) : slug ? store.listResources({ publishedOnly: false }).find((x) => x.slug === slug) : null;
        return r ?? fail(id || slug ? 'Resursen hittades inte.' : 'Ange id eller slug.');
      },
    },
    {
      name: 'edit_resource',
      title: 'Ändra delar av en resurs',
      description:
        'Ändra delar av en kunskapsartikels innehåll utan att skicka hela texten. Varje ändring är antingen ' +
        '{old_str, new_str} (old_str måste finnas exakt en gång; tom new_str tar bort) eller ' +
        '{section, content} (ersätter texten under rubriken section fram till nästa rubrik på samma eller högre nivå; ' +
        'remove: true tar bort avsnittet med rubrik). Allt eller inget: misslyckas en ändring sparas ingen. ' +
        'Titel, utdrag, kategori och publicering ändras med upsert_resource.',
      inputSchema: obj({
        id: uuid,
        edits: {
          type: 'array', minItems: 1, maxItems: 50,
          items: obj({
            old_str: { type: 'string', maxLength: 20000 },
            new_str: { type: 'string', maxLength: 20000 },
            section: { type: 'string', maxLength: 200 },
            content: { type: 'string', maxLength: 50000 },
            remove: { type: 'boolean' },
          }),
        },
      }, ['id', 'edits']),
      annotations: RW,
      handler: ({ id, edits }) => {
        const r = store.getResource(id);
        if (!r) return fail('Resursen hittades inte.');
        const out = editMarkdown(r.content, edits);
        if (out.error) return fail(out.error);
        if (out.content.length > 100000) return fail('Innehållet blir för långt (högst 100 000 tecken).');
        return store.updateResource(id, { content: out.content });
      },
    },
    {
      name: 'delete_resource',
      title: 'Ta bort resurs',
      description: 'Radera en kunskapsartikel permanent.',
      inputSchema: obj({ id: uuid }, ['id']),
      annotations: DESTRUCTIVE,
      handler: ({ id }) => (store.deleteResource(id) ? { deleted: id } : fail('Resursen hittades inte.')),
    },
    {
      name: 'list_categories',
      title: 'Lista kategorier',
      description: 'Lista alla kategorier (subject, age, app_type, device) med id att använda vid app-uppdateringar.',
      inputSchema: obj({ type: { type: 'string', minLength: 1 } }),
      annotations: RO,
      handler: ({ type }) => store.listCategories({ type }).sort((a, b) => a.type.localeCompare(b.type) || a.sort_order - b.sort_order),
    },
    {
      name: 'upsert_category',
      title: 'Skapa eller uppdatera kategori',
      description: 'Skapa en ny kategori, eller uppdatera en befintlig när id anges.',
      inputSchema: obj({
        id: uuid,
        name: { type: 'string', minLength: 1, maxLength: 60 },
        slug: { type: 'string', pattern: '^[a-z0-9-]+$', maxLength: 60 },
        type: { type: 'string', minLength: 1, maxLength: 40 },
        description: { type: 'string', maxLength: 300 },
        icon: { type: 'string', maxLength: 60 },
        color: { type: 'string', maxLength: 40 },
        sort_order: { type: 'integer', minimum: 0, maximum: 9999 },
      }),
      annotations: RW,
      handler: ({ id, ...fields }) => {
        const patch = defined(fields);
        if (id) {
          if (!Object.keys(patch).length) return fail('Inget att uppdatera.');
          return store.updateCategory(id, patch) ?? fail('Kategorin hittades inte.');
        }
        if (!patch.name || !patch.slug || !patch.type) return fail('name, slug och type krävs för en ny kategori.');
        return store.createCategory(patch);
      },
    },
    {
      name: 'delete_category',
      title: 'Ta bort kategori',
      description: 'Radera en kategori permanent (den tas bort från alla appar).',
      inputSchema: obj({ id: uuid }, ['id']),
      annotations: DESTRUCTIVE,
      handler: ({ id }) => (store.deleteCategory(id) ? { deleted: id } : fail('Kategorin hittades inte.')),
    },
    {
      name: 'list_settings',
      title: 'Lista inställningar',
      description: 'Läs plattformens inställningar: varumärke, tema, typsnitt, SEO/AEO, analys och startsidans sektioner.',
      inputSchema: obj({ key_prefix: { type: 'string', minLength: 1 } }),
      annotations: RO,
      handler: ({ key_prefix }) => store.listSettings({ keyPrefix: key_prefix }),
    },
    {
      name: 'get_setting',
      title: 'Läs en inställning',
      description: 'Läs en plattformsinställning med dess nyckel (t.ex. weekly_app_id). Alla nycklar: list_settings.',
      inputSchema: obj({ key: { type: 'string', minLength: 1, maxLength: 120 } }, ['key']),
      annotations: { ...RO, idempotentHint: true },
      handler: ({ key }) => store.listSettings({ keyPrefix: key }).find((x) => x.key === key)
        ?? fail(`Ingen inställning med nyckeln "${key}". Se list_settings (key_prefix filtrerar).`),
    },
    {
      name: 'send_weekly_letter',
      title: 'Veckobrevet till skaparna',
      description: 'Veckobrevet går ut av sig själv på måndagar kl. 08 (svensk tid). dry_run (standard) visar vad som skulle skickas, utan adresser; dry_run: false skickar nu.',
      inputSchema: obj({ dry_run: { type: 'boolean', default: true } }),
      annotations: RW,
      handler: ({ dry_run = true }) => store.sendWeeklyDigest({ dryRun: dry_run }),
    },
    {
      name: 'agent_usage',
      title: 'Hur agenter använder /mcp',
      description: 'Per dag de senaste `days` dagarna: vilka klienter som ansluter (Claude Code, Cursor, Hermes …), vilka som anropar mest och vad (callers), anrop per verktyg med fel och de vanligaste felmeddelandena, ' +
        'verktyg agenter letar efter som inte finns, och vägen guide → kontroll → inskick → kortbild. Inga argument eller personuppgifter. ' +
        'Använd det för att förbättra verktygens namn, beskrivningar och felmeddelanden. role: public, partner eller admin (standard: alla).',
      inputSchema: obj({ days: { type: 'integer', minimum: 1, maximum: 90, default: 30 }, role: { type: 'string', enum: ['public', 'partner', 'admin'] } }),
      annotations: RO,
      handler: ({ days = 30, role }) => store.mcpUsage({ days, role }),
    },
    {
      name: 'search_misses',
      title: 'Sökningar utan träff',
      description: 'Ord som besökare sökt efter på skolappar.org utan att hitta någon app, de senaste `days` dagarna, vanligast först – vad katalogen saknar. ' +
        'Bara orden och hur ofta, inget om vem som sökte. Ett ord som återkommer är en idé (create_idea) eller ett ord en befintlig app borde nämna i sin beskrivning.',
      inputSchema: obj({ days: { type: 'integer', minimum: 1, maximum: 90, default: 30 }, limit: { type: 'integer', minimum: 1, maximum: 200, default: 50 } }),
      annotations: RO,
      handler: ({ days = 30, limit = 50 }) => store.searchMisses({ days, limit }),
    },
    {
      name: 'journey',
      title: 'Provföräldern: hela vägen en förälders agent går',
      description: 'Varje morgon (från 05 UTC) går en provförälder hela vägen utifrån: Shipholms MCP med ett enda anrop, publicera en liten sida ' +
        '(provforaldern-sajt.shipholm.dev), att den visas från den delade servern, uppläsning, AI, Shipholms intyg, submit_app med dry_run hos Skolappar ' +
        'och att Studio svarar. Svarar med senaste körningen, steg för steg. run: true kör nu (ett par minuter). Ett fel mejlas till report_email en gång om dagen.',
      inputSchema: obj({ run: { type: 'boolean', default: false } }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
      handler: async ({ run = false }) => {
        if (!journey) fail('Provföräldern är inte påslagen här.');
        return run ? journey.run() : (journey.last() || { note: 'Ingen körning än. Kör med run: true.' });
      },
    },
    {
      name: 'indexnow',
      title: 'IndexNow: säg till Bing att något är nytt',
      description: 'Med inställningen indexnow = true skickar servern en gång i timmen adresserna som ändrats (godkända och ändrade appar, resurser) ' +
        'till IndexNow, som Bing, Yandex, Seznam och Naver delar. Google är inte med (den läser sitemap.xml). Första körningen skickar alla appar, sidorna och ' +
        '"Vad ska man kunna?". Nyckeln (inställningen indexnow_key) visas på /<nyckel>.txt. Utan argument: senaste körningen. run: true kör nu; ' +
        'urls: skicka just de adresserna (sökvägar som /app/klockan eller hela adresser på sajten).',
      inputSchema: obj({ run: { type: 'boolean', default: false }, urls: { type: 'array', items: { type: 'string' }, maxItems: 1000 } }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      handler: async ({ run = false, urls }) => {
        if (!indexNow) fail('IndexNow finns inte här.');
        if (urls?.length) return indexNow.submit(urls);
        return run ? indexNow.run() : (indexNow.last() || { note: 'Ingen körning än. Sätt indexnow = true eller kör med run: true.', on: store.getSetting('indexnow') === true });
      },
    },
    {
      name: 'recheck_apps',
      title: 'Kontrollera alla publicerade appar igen',
      description: 'Kör den automatiska kontrollen (check_app) på varje publicerad app igen, en i taget, och sparar resultatet – ' +
        'till exempel efter att kontrollen lärt sig något nytt (vad appen behöver internet för, som katalogen visar på kortet). ' +
        'Svarar med hur många som kontrollerades, hur många som kan väljas i klassläget och vilka som behöver internet.',
      inputSchema: obj({}),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
      handler: async () => {
        if (!checkApp) fail('Kontrollen är inte tillgänglig just nu.');
        const apps = store.listAdminApps().filter((a) => ['approved', 'featured'].includes(a.status));
        const online = [];
        let failed = 0;
        let classMode = 0;
        for (const a of apps) {
          try {
            const result = await checkApp(a.url);
            store.saveCheck(a.id, result);
            if (result.class_mode) classMode += 1;
            if (result.needs_internet?.length) online.push({ title: a.title, needs_internet: result.needs_internet });
          } catch { failed += 1; }
        }
        return { checked: apps.length - failed, failed, class_mode: classMode, needs_internet: online };
      },
    },
    {
      name: 'list_reports',
      title: 'Rapporterade appar',
      description: 'Rapporter från besökare: olämpligt innehåll (inappropriate), fel ämne eller ålder (mistagged), fungerar inte (broken) eller annat (other), med meddelande. ' +
        'status open (standard), handled eller all. open_reports_for_app säger hur många som rapporterat samma app. Titta här först varje gång.',
      inputSchema: obj({ status: { type: 'string', enum: ['open', 'handled', 'all'], default: 'open' } }),
      annotations: RO,
      handler: ({ status = 'open' }) => ({ open: store.openReportCount(), reports: store.listReports({ status }) }),
    },
    {
      name: 'handle_report',
      title: 'Hantera en rapport',
      description: 'delist: ta bort appen ur katalogen direkt (note blir skälet; alla öppna rapporter för appen stängs; en Shipholm-adress lämnas tillbaka). ' +
        'resolved: rättat (t.ex. kategorier med update_app). dismissed: inget fel. Vid olämpligt innehåll som stämmer: delist först, fråga sen.',
      inputSchema: obj({ id: uuid, action: { type: 'string', enum: ['delist', 'resolved', 'dismissed'] }, note: { type: 'string', maxLength: 500 } }, ['id', 'action']),
      annotations: RW,
      handler: async ({ id, action, note }) => {
        const out = store.handleReport(id, { action, note }) ?? fail('Ingen rapport med det id:t.');
        const address = out.delisted_app_id ? await store.syncAddress(out.delisted_app_id) : null;
        return address ? { ...out, address } : out;
      },
    },
    {
      name: 'confirm_email',
      title: 'Markera en e-postadress som bekräftad',
      description: 'Alla appar med den här skapar-adressen räknas som bekräftade, som om länken i bekräftelsemejlet hade öppnats. Skickar inget. ' +
        'Bara när Magnus vet att adressen är rätt (t.ex. hans egen).',
      inputSchema: obj({ email: { type: 'string', format: 'email', maxLength: 254 } }, ['email']),
      annotations: RW,
      handler: ({ email }) => ({ email, confirmed_apps: store.confirmAddress(email) }),
    },
    {
      name: 'list_mailings',
      title: 'Mejlen till skaparna',
      description: 'De fem mallarna (godkand, en-vecka, en-manad, villkor, nyheter) med schema, hur många som gått ut, platshållare och de senaste utskicken. ' +
        'godkand, en-vecka och en-manad skickas av sig själva; villkor och nyheter skickas med send_mailing. Mallarna är filer i repot (server/content/mail/).',
      inputSchema: obj({ limit: { type: 'integer', minimum: 1, maximum: 500, default: 50 } }),
      annotations: RO,
      handler: ({ limit = 50 }) => store.mailingsOverview({ limit }),
    },
    {
      name: 'preview_mailing',
      title: 'Förhandsvisa ett mejl',
      description: 'En mall ifylld för en app (app_id, annars den första i katalogen). subject och body ersätter mallens text för förhandsvisningen.',
      inputSchema: obj({
        kind: { type: 'string', enum: ['godkand', 'en-vecka', 'en-manad', 'villkor', 'nyheter'] },
        app_id: uuid, subject: { type: 'string', maxLength: 200 }, body: { type: 'string', maxLength: 20000 },
        andringar: { type: 'string', maxLength: 5000 }, galler_fran: { type: 'string', maxLength: 40 },
      }, ['kind']),
      annotations: RO,
      handler: ({ kind, app_id, subject, body, andringar, galler_fran }) =>
        store.previewMailing({ kind, appId: app_id, subject, body, vars: { ...(andringar ? { andringar } : {}), ...(galler_fran ? { galler_fran } : {}) } }) ?? fail('Ingen sådan mall.'),
    },
    {
      name: 'send_mailing',
      title: 'Skicka villkor eller nyheter till skaparna',
      description: 'Ett mejl till alla med en publicerad app och bekräftad adress, en gång per ref. villkor: ref är villkorens version (standard: den nuvarande), kräver andringar och galler_fran ' +
        '(minst 30 dagar fram), går ut även till den som stängt av utskick. nyheter: ref är ett kort id (t.ex. 2026-12-ljud-ai), subject/body ersätter mallens text, går inte till den som stängt av. ' +
        'dry_run (standard) visar antal och ett exempel utan adresser. Skicka på riktigt bara när Magnus har sagt till.',
      inputSchema: obj({
        kind: { type: 'string', enum: ['villkor', 'nyheter'] },
        ref: { type: 'string', maxLength: 60 }, subject: { type: 'string', maxLength: 200 }, body: { type: 'string', maxLength: 20000 },
        andringar: { type: 'string', maxLength: 5000 }, galler_fran: { type: 'string', maxLength: 40 },
        dry_run: { type: 'boolean', default: true },
      }, ['kind']),
      annotations: RW,
      handler: async ({ kind, ref, subject, body, andringar, galler_fran, dry_run = true }) => {
        const out = await store.sendBroadcast({ kind, ref, subject, body, vars: { ...(andringar ? { andringar } : {}), ...(galler_fran ? { galler_fran } : {}) }, dryRun: dry_run });
        if (out.error) fail(out.error);
        return out;
      },
    },
    {
      name: 'check_curriculum',
      title: 'Har läroplanen ändrats hos Skolverket?',
      description: 'Jämför läroplanen vi har sparad (centralt innehåll, syfte, kriterier, läroplanens delar) med Skolverkets öppna data: version, ändringsdatum och själva texten. ' +
        'Ändrar ingenting. Servern gör samma kontroll en gång om dygnet; senaste svaret står också i platform_stats (curriculum_check). ' +
        'changed: true betyder att scripts/lgr22.mjs behöver köras och diffen läsas.',
      inputSchema: obj({}),
      annotations: { ...RO, openWorldHint: true },
      handler: async () => (checkCurriculumNow ? await checkCurriculumNow() : fail('Kontrollen är inte tillgänglig här.')),
    },
    {
      name: 'set_setting',
      title: 'Ändra inställning',
      description: 'Skriv en plattformsinställning (varumärke, tema, typsnitt, SEO/AEO, analys, startsidans sektioner). Värdet är JSON.',
      inputSchema: {
        type: 'object',
        properties: {
          key: { type: 'string', minLength: 1, maxLength: 120 },
          value: { description: 'Valfritt JSON-värde (sträng, tal, boolean, objekt, lista eller null).' },
        },
        required: ['key'],
        additionalProperties: false,
      },
      annotations: RW,
      handler: ({ key, value }) => store.setSetting(key, value),
    },
  ];
  return tools;
}

class ToolFailure extends Error {}
function fail(message) {
  throw new ToolFailure(message);
}

export function createMcpHandler({ store, images, checkApp, journey, content, curriculum, stigen, checkCurriculumNow, indexNow, siteUrl = 'https://www.skolappar.org', log = console }) {
  const adminTools = createTools({ store, images, checkApp, journey, curriculum, checkCurriculumNow, indexNow });
  const publicTools = createPublicTools({ store, images, checkApp, content, curriculum, stigen, siteUrl, fail, imageHint: IMAGE_HINT, categoryHint: CATEGORY_HINT });
  // With a key: the administration, plus the open tools it has no version of (submit_app, app_status …).
  const adminNames = new Set(adminTools.map((t) => t.name));
  // What agents send instead of the field's name (agent_usage, 2026-11-27): another word for the same
  // field, and an app's address or name where its id is asked for. Translated before the check, so
  // the agent is not sent back for something the tool can understand; a field the tool does not take
  // at all is still refused.
  const SYNONYMS = { grade: 'stage', app_id: 'id', image: 'image_url', sort: 'order_by', order_by: 'sort' };
  const IMAGE_TOOLS = new Set(['set_app_image', 'set_my_app_image']);
  const APP_REF_TOOLS = new Set(['get_app', 'app_status', 'app_stats', 'check_app', 'update_app', 'set_app_image',
    'update_my_app', 'set_my_app_image', 'withdraw_my_app', 'review_change', 'resend_mail', 'request_improvements']);
  const RESOURCE_REF_TOOLS = new Set(['get_resource', 'edit_resource', 'upsert_resource', 'delete_resource']);
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const unwrap = (v) => String(v).trim().replace(/^[<"'`{[(]+|[>"'`}\])]+$/g, '').trim();

  /** An app's id from its id, address, name, title or shortened id – or a ToolFailure that says why not. */
  function appRef(ref, tool, ctx) {
    const admin = ctx.role === 'admin';
    const hits = store.matchApps(ref, { publishedOnly: !admin && tool !== 'app_status', all: admin });
    if (hits.length === 1) return hits[0].id;
    if (!hits.length) {
      throw new ToolFailure(`Hittar ingen app som "${ref}". Ange appens id (från list_apps eller submit_app), hela adressen ` +
        '(https://namn.skolappar.org/ eller namn.shipholm.dev) eller namnet i adressen (namn).');
    }
    // more than one: say which, as far as the caller may see them (an open caller: listed apps only)
    const shown = hits.filter((a) => admin || ['approved', 'featured'].includes(a.status)).slice(0, 10);
    throw new ToolFailure(`Flera appar passar "${ref}" (${hits.length}). Ange appens id` +
      (shown.length ? `: ${shown.map((a) => `${a.id} (${a.title}, ${a.url}${admin ? `, ${a.status}` : ''})`).join('; ')}.` : ' eller hela adressen.'));
  }

  /** A resource's id from its id, slug, address (…/resurser/<slug>) or title. */
  function resourceRef(ref) {
    let r = unwrap(ref);
    if (/[/.]/.test(r)) r = r.replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').pop();
    const all = store.listResources({ publishedOnly: false });
    const hits = all.filter((x) => x.slug === r.toLowerCase());
    const byTitle = hits.length ? hits : all.filter((x) => String(x.title || '').trim().toLowerCase() === r.toLowerCase());
    if (byTitle.length === 1) return byTitle[0].id;
    throw new ToolFailure(byTitle.length ? `Flera resurser heter "${ref}". Ange id: ${byTitle.map((x) => `${x.id} (${x.slug})`).join(', ')}.`
      : `Hittar ingen resurs som "${ref}". Ange id eller slug från list_resources.`);
  }

  function agentArgs(tool, args, ctx) {
    if (!args || typeof args !== 'object' || Array.isArray(args)) return args;
    const known = tool.inputSchema?.properties || {};
    const out = { ...args };
    const move = (from, to) => { if (from in out && !(from in known) && to in known && !(to in out)) { out[to] = out[from]; delete out[from]; } };
    for (const [from, to] of Object.entries(SYNONYMS)) move(from, to);
    if (IMAGE_TOOLS.has(tool.name)) move('url', 'image_url');        // the picture's address
    else if (APP_REF_TOOLS.has(tool.name)) move('url', 'id');         // the app's address, where its id is asked for
    if ('app' in out && !('app' in known)) move('app', APP_REF_TOOLS.has(tool.name) && 'id' in known && (tool.name !== 'check_app' || UUID_RE.test(String(out.app))) ? 'id' : 'url');
    // a number sent as text ("limit": "50") where a whole number is asked for
    for (const [k, v] of Object.entries(out)) if (known[k]?.type === 'integer' && typeof v === 'string' && /^\s*\d+\s*$/.test(v)) out[k] = Number(v);
    // a key copied with what was around it ("Bearer sapp_…", quotes)
    if (typeof out.app_key === 'string') out.app_key = unwrap(out.app_key).replace(/^(bearer\s+|app_key\s*[:=]\s*)/i, '').trim();
    if (RESOURCE_REF_TOOLS.has(tool.name) && typeof out.id === 'string' && !UUID_RE.test(unwrap(out.id))) {
      if (tool.name === 'get_resource') {
        // a slug in id: read it as the slug (an address too), unless a slug is given as well
        const slug = unwrap(out.id).replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').pop().toLowerCase();
        if (!out.slug || out.slug === slug) { out.slug = slug; delete out.id; } else out.id = resourceRef(out.id);
      } else out.id = resourceRef(out.id);
    } else if (RESOURCE_REF_TOOLS.has(tool.name) && typeof out.id === 'string') out.id = unwrap(out.id).toLowerCase();
    if (tool.name === 'get_resource' && typeof out.slug === 'string' && /[/.]/.test(out.slug)) {
      out.slug = unwrap(out.slug).replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').pop().toLowerCase();
    }
    if (APP_REF_TOOLS.has(tool.name) && typeof out.id === 'string') {
      const ref = unwrap(out.id);
      if (!ref) throw new ToolFailure('Ange appens id – eller dess adress eller namnet i adressen.');
      if (UUID_RE.test(ref)) out.id = ref.toLowerCase();
      else {
        const id = appRef(ref, tool.name, ctx);
        if (tool.name === 'check_app' && ctx.role !== 'admin') { delete out.id; out.url ??= store.getApp(id, { admin: true }).url; } else out.id = id;
      }
    }
    return out;
  }

  // A tool name that only exists with a key, or a near miss of one that exists (agent_usage 2026-12:
  // journey, request_improvements and list_submissions were called without a key, apps_status for
  // app_status). The open caller is told it is for administrators and what it can use instead.
  const OPEN_INSTEAD = {
    list_submissions: 'Dina egna inskickade appar: my_apps (med deras id) eller app_status.',
    request_improvements: 'Vad granskaren bett om står som reason i app_status; rätta appen och anropa update_my_app.',
    update_app: 'Din egen app: update_my_app med id och app_key.',
    set_app_image: 'Din egen app: set_my_app_image med id och app_key.',
    delete_app: 'Din egen app: withdraw_my_app med id och app_key.',
    create_app: 'Skicka in en app: submit_app.',
    list_changes: 'En ändring av din egen app syns som change i app_status.',
    review_change: 'En ändring av din egen app syns som change i app_status.',
    resend_mail: 'Tappad app_key: recover_app_keys.',
    app_analytics: 'Statistik för en app: app_stats.',
    play_overview: 'Statistik för en app: app_stats.',
    platform_stats: 'Apparna i katalogen: list_apps (svaret har total).',
  };
  const ALIASES = { apps_status: 'app_status', app_state: 'app_status', status: 'app_status', my_app: 'my_apps', list_app: 'list_apps', get_apps: 'list_apps',
    search_apps: 'list_apps', guide: 'get_guide', curriculum: 'get_curriculum', get_categories: 'list_categories', submit: 'submit_app',
    update_my_apps: 'update_my_app', get_settings: 'list_settings', publish_app: 'publish_on_shipholm' };
  const distance = (a, b) => {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    return d[a.length][b.length];
  };
  function unknownTool(name, ctx) {
    const n = String(name ?? '');
    if (ctx.role !== 'admin' && adminNames.has(n)) {
      const extra = n === 'journey' ? 'Provförälderns körningar läses av Skolappar.' : OPEN_INSTEAD[n] || 'Se tools/list för det du kan använda utan nyckel.';
      return { result: { content: [{ type: 'text', text: `${n} är bara för Skolappars administratörer (kräver administrationsnyckel). ${extra}` }], isError: true } };
    }
    const names = [...byName[ctx.role].keys()];
    const near = names.includes(ALIASES[n]) ? ALIASES[n]
      : names.map((t) => [t, distance(n.toLowerCase(), t)]).filter(([, d]) => d <= 2).sort((a, b) => a[1] - b[1])[0]?.[0];
    return { error: { code: -32602, message: `Unknown tool: ${n}.${near ? ` Menade du ${near}?` : ''} Se tools/list.` } };
  }

  const toolsFor = {
    public: publicTools,
    admin: [...adminTools, ...publicTools.filter((t) => !adminNames.has(t.name))],
  };
  const byName = {
    public: new Map(toolsFor.public.map((t) => [t.name, t])),
    admin: new Map(toolsFor.admin.map((t) => [t.name, t])),
  };

  async function callTool(params, ctx) {
    const tool = byName[ctx.role].get(params?.name);
    if (!tool) return unknownTool(params?.name, ctx);
    let args = params.arguments ?? {};
    try {
      args = agentArgs(tool, args, ctx);
    } catch (err) {
      if (err instanceof ToolFailure) return { result: { content: [{ type: 'text', text: err.message }], isError: true } };
      throw err;
    }
    // an unknown field is an error, not silently dropped: an agent that misspells one, or uses a field
    // from an older guide, must not be told "ok" when nothing it meant was done
    const known = tool.inputSchema?.properties || {};
    const extra = tool.inputSchema?.additionalProperties === false && args && typeof args === 'object' && !Array.isArray(args)
      ? Object.keys(args).filter((k) => !(k in known)) : [];
    if (extra.length) {
      return { result: { content: [{ type: 'text', text: `Ogiltig indata: okänt fält ${extra.join(', ')}. ${tool.name} tar: ${Object.keys(known).join(', ') || 'inga fält'}.` }], isError: true } };
    }
    let input;
    try {
      input = validate(tool.inputSchema, args);
    } catch (err) {
      if (err instanceof ValidationError) {
        return { result: { content: [{ type: 'text', text: `Ogiltig indata: ${err.message}` }], isError: true } };
      }
      throw err;
    }
    try {
      const data = await tool.handler(input, ctx);
      return {
        result: {
          content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
          structuredContent: { result: data },
        },
      };
    } catch (err) {
      if (!(err instanceof ToolFailure)) log.error?.(`mcp tool ${tool.name} failed: ${err?.message || err}`);
      return { result: { content: [{ type: 'text', text: err instanceof ToolFailure ? err.message : `Fel: ${err?.message || 'okänt fel'}` }], isError: true } };
    }
  }

  async function handleMessage(msg, ctx) {
    if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      return { jsonrpc: '2.0', id: msg?.id ?? null, error: { code: -32600, message: 'Invalid Request' } };
    }
    const isNotification = msg.id === undefined;
    let outcome;
    switch (msg.method) {
      case 'initialize': {
        const requested = msg.params?.protocolVersion;
        store.recordMcp?.({ role: ctx.partner ? 'partner' : ctx.role, client: msg.params?.clientInfo?.name || ctx.client, kind: 'connect' });
        outcome = {
          result: {
            protocolVersion: PROTOCOL_VERSIONS.includes(requested) ? requested : PROTOCOL_VERSIONS[0],
            capabilities: { tools: { listChanged: false } },
            serverInfo: { name: 'skolappar', title: ctx.role === 'admin' ? 'Skolappar admin' : 'Skolappar', version: '1.1.0' },
            instructions: ctx.role === 'admin'
              ? 'Administrera skolappar.org: granska tips (list_submissions) och ändringar av publicerade appar (list_changes, review_change), prova appen, sätt kategorier och bild, ' +
                'godkänn (update_app status approved, bara när e-postadressen är bekräftad), be om förbättringar (request_improvements: brister skaparens agent kan rätta – ' +
                'det vanliga när en app inte är tillräckligt bra än) eller avslå (rejected: hör inte hemma i katalogen). ' +
                'Hantera även idéer, resurser, kategorier och inställningar. Veckans spelraket på startsidan väljs med set_setting weekly_app_id (en publicerad apps id; tom sträng döljer platsen) – ' +
                'helst en app där barnen stannar enligt play_overview (alla appars spelsiffror i ett anrop: longest_played, andel klara omgångar; läs inte app_stats app för app). ' +
                'Artiklar (resurser, Markdown): läs med get_resource, ändra delar med edit_resource (exakt text eller ett helt avsnitt), skapa eller ändra titel och publicering med upsert_resource; ' +
                'en dold eller flyttad artikel pekas vidare med set_setting resource_redirects ({slug: sökväg}). ' +
                'Veckobrevet till skaparna går ut av sig självt på måndagar kl. 08; send_weekly_letter visar vad som skulle skickas. ' +
                'Rapporter från besökare: list_reports först varje gång; olämpligt innehåll som stämmer avlistas direkt med handle_report (delist). ' +
                'Hur agenter använder /mcp (klienter, fel, verktyg som saknas): agent_usage – föreslå bättre namn, beskrivningar och felmeddelanden, ändra inte själv. ' +
                'Mejlen till skaparna (godkänd, en vecka, en månad, villkor, nyheter): list_mailings; villkor och nyheter skickas med send_mailing, bara när Magnus säger till.'
              : PUBLIC_INSTRUCTIONS,
          },
        };
        break;
      }
      case 'ping':
        outcome = { result: {} };
        break;
      case 'tools/list':
        outcome = {
          result: {
            tools: toolsFor[ctx.role].map(({ name, title, description, inputSchema, annotations }) => ({ name, title, description, inputSchema, annotations })),
          },
        };
        break;
      case 'tools/call': {
        outcome = await callTool(msg.params, ctx);
        // count it: the tool, and whether it worked, was refused for its input, or failed (with why)
        const text = outcome.result?.content?.[0]?.text || outcome.error?.message || '';
        const result = outcome.error ? 'unknown_tool' : !outcome.result?.isError ? 'ok' : text.startsWith('Ogiltig indata') ? 'invalid' : 'error';
        store.recordMcp?.({ role: ctx.partner ? 'partner' : ctx.role, client: ctx.client, kind: 'call',
          name: String(msg.params?.name || ''), outcome: result, detail: result === 'ok' || result === 'unknown_tool' ? '' : text });
        break;
      }
      default:
        if (msg.method.startsWith('notifications/')) outcome = { result: null };
        else outcome = { error: { code: -32601, message: `Method not found: ${msg.method}` } };
    }
    if (isNotification) return null;
    return { jsonrpc: '2.0', id: msg.id, ...outcome };
  }

  /**
   * Handle a parsed JSON-RPC body (single message or batch). Returns the response body or null (202).
   * ctx.role: 'admin' (a valid key) or 'public' (no key); ctx.submitAllowed: the caller's rate limit.
   */
  async function handle(body, ctx = { role: 'admin' }) {
    if (Array.isArray(body)) {
      const out = (await Promise.all(body.map((m) => handleMessage(m, ctx)))).filter(Boolean);
      return out.length ? out : null;
    }
    return handleMessage(body, ctx);
  }

  return { handle, tools: toolsFor.admin, publicTools: toolsFor.public };
}
