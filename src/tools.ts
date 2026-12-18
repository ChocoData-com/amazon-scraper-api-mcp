/**
 * Tool catalogue and dispatcher, kept apart from the stdio server in index.ts
 * so both can be unit-tested without an API key or a transport.
 */
import type { AmazonScraperAPI } from 'amazon-scraper-api-sdk';

const DOMAINS = [
  'com', 'co.uk', 'de', 'fr', 'it', 'es', 'nl', 'pl', 'se', 'ca',
  'com.mx', 'com.br', 'com.au', 'co.jp', 'sg', 'in', 'com.tr', 'ae', 'sa', 'eg',
];

const domain = { type: 'string', description: 'Amazon marketplace TLD', enum: DOMAINS, default: 'com' };

const zipCode = {
  type: 'string',
  description:
    'Optional delivery location: price, Buy Box, stock and delivery dates as a shopper at this postal code sees them. US ZIP ("10001"), UK postcode ("SW1A 1AA"), DE PLZ ("10115"); also fr, it, es, ca, com.mx, com.br, co.jp, se, pl, in, sg. Other marketplaces return 400. No extra credits.',
};

const country = {
  type: 'string',
  description: 'Optional 2-letter uppercase exit country (e.g. "US"). Defaults to the marketplace country; does not change the marketplace or currency.',
};

const list = {
  type: 'string',
  enum: ['best_sellers', 'new_releases'],
  default: 'best_sellers',
  description: '"best_sellers" (Best Sellers) or "new_releases" (Hot New Releases)',
};

const category = {
  type: 'string',
  description:
    'Chart category: a browse node id ("281407"), a department slug ("electronics"), "slug/node", or an Amazon Best Sellers / New Releases URL. Omit for the all-departments page. Get ids from amazon_bestseller_categories.',
};

/** Reads live Amazon pages; changes nothing. */
const LIVE_READ = { readOnlyHint: true, destructiveHint: false, openWorldHint: true };
/** Reads a job stored in the caller's own account. */
const OWN_READ = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
/** Creates a job that spends credits and cannot be undone, so clients should ask first. */
const START_JOB = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true };

export const TOOLS = [
  {
    name: 'amazon_product',
    title: 'Get Amazon product',
    annotations: { title: 'Get Amazon product', ...LIVE_READ },
    description:
      'Fetch structured data for a single Amazon product by ASIN. Returns ~55 fields including title, price, variations, reviews, category ladder, images. 5 credits.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '10-character Amazon ASIN, e.g. "B09HN3Q81F"' },
        domain,
        language: {
          type: 'string',
          description: 'Content language xx_YY (e.g. en_US, de_DE). Not all combos supported per marketplace.',
        },
        country,
        zip_code: zipCode,
      },
      required: ['query'],
    },
  },
  {
    name: 'amazon_search',
    title: 'Search Amazon',
    annotations: { title: 'Search Amazon', ...LIVE_READ },
    description:
      'Run an Amazon keyword search. Returns ONE results page: ranked product listings with organic/sponsored positions, prices, ratings, and image URLs. Call again with start_page to get further pages. 5 credits per page.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search keywords' },
        domain,
        sort_by: {
          type: 'string',
          enum: ['best_match', 'price_asc', 'price_desc', 'avg_customer_review', 'newest'],
          default: 'best_match',
        },
        start_page: { type: 'number', minimum: 1, default: 1, description: 'Results page to fetch (1-based)' },
        zip_code: { ...zipCode, description: zipCode.description + ' Not available for search on amazon.fr.' },
      },
      required: ['query'],
    },
  },
  {
    name: 'amazon_offers',
    title: 'List Amazon offers for a product',
    annotations: { title: 'List Amazon offers for a product', ...LIVE_READ },
    description:
      "Get every seller's offer for one Amazon ASIN: price, shipping, condition, seller name and rating, FBA, delivery dates, and the Buy Box winner. 10 offers per page; 5 credits per page returned. Use all_pages to fetch every page in one call.",
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '10-character Amazon ASIN, e.g. "B09HN3Q81F"' },
        domain,
        page: {
          type: 'number',
          minimum: 1,
          maximum: 100,
          default: 1,
          description: 'Offers page (1-based, 10 offers per page). The Buy Box and total_offers come with page 1. Not combinable with all_pages.',
        },
        all_pages: {
          type: 'boolean',
          default: false,
          description: 'Fetch every page up to max_pages in one request. 5 credits per page returned.',
        },
        max_pages: { type: 'number', minimum: 1, maximum: 10, default: 10, description: 'Most pages all_pages fetches (1-10).' },
        condition: { type: 'string', enum: ['new', 'used'], description: 'Only offers in this condition.' },
        prime_only: { type: 'boolean', default: false, description: 'Only Prime-eligible offers.' },
        zip_code: zipCode,
      },
      required: ['query'],
    },
  },
  {
    name: 'amazon_bestsellers',
    title: 'Get Amazon best sellers',
    annotations: { title: 'Get Amazon best sellers', ...LIVE_READ },
    description:
      'Get one page of an Amazon Best Sellers or Hot New Releases chart: 50 ranked products (rank, ASIN, title, price, rating, reviews), the category, its breadcrumbs and its subcategories with node ids. Page 1 = ranks 1-50, page 2 = ranks 51-100. 5 credits per page; a partial page (partial: true) is free.',
    inputSchema: {
      type: 'object',
      properties: {
        domain,
        list,
        category,
        page: { type: 'number', enum: [1, 2], default: 1, description: '1 (ranks 1-50) or 2 (ranks 51-100)' },
        country,
      },
    },
  },
  {
    name: 'amazon_bestseller_categories',
    title: 'List Amazon best seller categories',
    annotations: { title: 'List Amazon best seller categories', ...LIVE_READ },
    description:
      'List Amazon Best Sellers departments and subcategories with their slugs and browse node ids, to pick a category for amazon_bestsellers. Pass category to walk down the tree. Free (0 credits), cached 24 h.',
    inputSchema: {
      type: 'object',
      properties: { domain, list, category, country },
    },
  },
  {
    name: 'amazon_batch_create',
    title: 'Start an Amazon batch job',
    annotations: { title: 'Start an Amazon batch job', ...START_JOB },
    description:
      'Queue up to 1000 ASINs, search queries, offers lookups or Best Sellers pages for async processing. Returns a batch id - poll with amazon_batch_status or receive a webhook callback.',
    inputSchema: {
      type: 'object',
      properties: {
        endpoint: { type: 'string', enum: ['amazon.product', 'amazon.search', 'amazon.offers', 'amazon.bestsellers'] },
        items: {
          type: 'array',
          maxItems: 1000,
          items: {
            type: 'object',
            description: 'Same shape as the amazon_product, amazon_search, amazon_offers or amazon_bestsellers params',
          },
        },
        webhook_url: { type: 'string', format: 'uri', description: 'Optional HTTPS callback URL' },
      },
      required: ['endpoint', 'items'],
    },
  },
  {
    name: 'amazon_batch_status',
    title: 'Get Amazon batch results',
    annotations: { title: 'Get Amazon batch results', ...OWN_READ },
    description: 'Poll an async batch job for progress + results.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      required: ['id'],
    },
  },
];

export class UnknownToolError extends Error {}

type Client = Pick<
  AmazonScraperAPI,
  'product' | 'search' | 'offers' | 'bestsellers' | 'bestsellerCategories' | 'createBatch' | 'getBatch'
>;

/** Runs one tool call against the SDK client and returns the API's JSON. */
export async function callTool(client: Client, name: string, args: Record<string, unknown> = {}): Promise<unknown> {
  const a = args as any;
  switch (name) {
    case 'amazon_product':
      return client.product(a);
    case 'amazon_search':
      return client.search(a);
    case 'amazon_offers':
      return client.offers(a);
    case 'amazon_bestsellers':
      return client.bestsellers(a);
    case 'amazon_bestseller_categories':
      return client.bestsellerCategories(a);
    case 'amazon_batch_create':
      return client.createBatch(a);
    case 'amazon_batch_status':
      return client.getBatch(a.id);
    default:
      throw new UnknownToolError(`Unknown tool: ${name}`);
  }
}
