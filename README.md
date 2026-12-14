# amazon-scraper-api-mcp

[![npm](https://img.shields.io/npm/v/amazon-scraper-api-mcp)](https://www.npmjs.com/package/amazon-scraper-api-mcp)
[![npm downloads](https://img.shields.io/npm/dm/amazon-scraper-api-mcp)](https://www.npmjs.com/package/amazon-scraper-api-mcp)
[![license](https://img.shields.io/npm/l/amazon-scraper-api-mcp)](./LICENSE)
[![Glama MCP server](https://glama.ai/mcp/servers/ChocoData-com/amazon-scraper-api-mcp/badges/score.svg)](https://glama.ai/mcp/servers/ChocoData-com/amazon-scraper-api-mcp)

**MCP (Model Context Protocol) server for [Amazon Scraper API](https://www.amazonscraperapi.com/).** Plugs into Claude Desktop, Cursor, Claude Code, Continue, or any MCP-compatible AI client. Gives your model live Amazon product data, every seller's offers, Best Sellers and New Releases charts, and delivery-location pricing by ZIP or postcode as first-class tool calls.

## What it unlocks

> "Find me the highest-rated wireless earbuds under $150 on amazon.com, then check if they're cheaper on amazon.de"

That's **one prompt**. Without MCP, your AI can't fetch Amazon pages (Amazon blocks LLM browsing) and has zero recency for prices and stock. With this MCP server, it calls `amazon_search` + `amazon_product` directly and comes back with structured data from [Amazon Scraper API](https://www.amazonscraperapi.com/).

## Tools exposed

| Tool | What it does | Typical use | Cost |
|---|---|---|---|
| `amazon_product` | Fetch one product by ASIN, optionally for a delivery `zip_code` | "get price + rating for B09HN3Q81F" | 5 credits |
| `amazon_search` | Keyword search with sort and pagination (one page per call), optional `zip_code` | "top 10 cast iron skillets under $50" | 5 credits per page |
| `amazon_offers` | Every seller's offer for an ASIN: price, shipping, condition, seller rating, FBA, Buy Box winner. `page` or `all_pages`, `condition`, `prime_only`, `zip_code` | "who else sells B09HN3Q81F and for how much?" | 5 credits per page returned |
| `amazon_bestsellers` | One Best Sellers or New Releases chart page: 50 ranked products with ASIN, price, rating | "top 50 best sellers in Electronics on amazon.de" | 5 credits per page; partial pages free |
| `amazon_bestseller_categories` | Department slugs and subcategory node ids for `amazon_bestsellers` | "which categories can I pull best sellers for?" | free |
| `amazon_batch_create` | Queue up to 1000 products, searches, offers lookups or chart pages for async processing | "scrape all 500 products in my catalog, webhook me when done" | per item, as above |
| `amazon_batch_status` | Poll a batch's progress | "how much of batch xyz is done?" | free |

Each returns structured JSON: title, price, rating, reviews count, availability, buybox, variants, images, bullets, categories, spec tables; offers and chart items for the new tools.

### Delivery location

`amazon_product`, `amazon_search` and `amazon_offers` take an optional `zip_code` (US ZIP `10001`, UK postcode `SW1A 1AA`, DE PLZ `10115`; also fr, it, es, ca, com.mx, com.br, co.jp, se, pl, in, sg). Price, Buy Box, stock and delivery dates come back as a shopper at that address sees them, with a `delivery_location` object confirming where Amazon rendered the page. No extra credits.

## Benchmark (live production, 2026-04)

| Metric | Value |
|---|---|
| Median latency (product, US) | **~2.6 s** |
| P95 latency | **~6 s** |
| Price | **$0.90 / 1,000 requests (5,000 credits)** pay-as-you-go (plans from $19/mo) |
| Free tier | 1,000 requests (5,000 credits), one time |
| Billing unit | per successful request, 5 credits; failed requests cost 0 |
| Marketplaces | **20+** |

## Claude Desktop setup

Edit `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS) or `%APPDATA%\Claude\claude_desktop_config.json` (Windows):

```json
{
  "mcpServers": {
    "amazon-scraper": {
      "command": "npx",
      "args": ["-y", "amazon-scraper-api-mcp"],
      "env": {
        "ASA_API_KEY": "asa_live_..."
      }
    }
  }
}
```

Restart Claude Desktop. Tools appear under the MCP icon in the chat composer.

## Cursor setup

Settings → **MCP** → **Add server**:
- **Command:** `npx -y amazon-scraper-api-mcp`
- **Env:** `ASA_API_KEY=asa_live_...`

## Claude Code setup

```bash
claude mcp add amazon-scraper -- npx -y amazon-scraper-api-mcp
# then set ASA_API_KEY in the environment Claude Code runs in
```

## Example conversation (Claude Desktop)

> **You:** What's the current price of AirPods Pro 3rd gen on amazon.com?
>
> **Claude:** *[calls `amazon_product` with ASIN B09HN3Q81F]*
>
> The AirPods Pro 3rd gen are currently **$199.00** on amazon.com, down from $249.00 (20% off). They have a 4.7-star rating from 58,214 reviews and are in stock, shipping from and sold by Amazon.com with Prime.

> **You:** Compare that to the German Amazon listing.
>
> **Claude:** *[calls `amazon_product` with `query=B09HN3Q81F, domain=de`]*
>
> On **amazon.de** the same product is listed at **229.00 EUR**. At today's exchange rate that's about $245, roughly 23% more than the US price. German listing ships from Amazon and qualifies for Prime delivery.

> **You:** Who else sells it in the US, and what would a buyer in Honolulu pay?
>
> **Claude:** *[calls `amazon_offers` with `query=B09HN3Q81F, domain=com, zip_code=96813`]*
>
> The tool returns every offer with seller, price, shipping cost and delivery date for ZIP 96813, plus the Buy Box winner for that address.

> **You:** What are the top new releases in Electronics right now?
>
> **Claude:** *[calls `amazon_bestsellers` with `list=new_releases, category=electronics`]*
>
> The tool returns ranks 1-50 with ASIN, title, price and rating; `page=2` gives ranks 51-100.

## Why this vs. a generic "browse the web" MCP

Generic browser tools that try to load `amazon.com` typically get blocked (robot check) or serve a mobile-stripped page. This server routes every call through [Amazon Scraper API](https://www.amazonscraperapi.com/), which:

- Detects and retries robot/CAPTCHA pages through escalating proxy tiers
- Returns structured JSON (typed fields), not HTML soup
- Supports 20+ marketplaces with country-matched residential IPs
- Handles batch (hundreds to thousands of ASINs) with webhook delivery

## Error handling

Errors are surfaced to the model as tool errors whose message carries the HTTP status and the API's error code, for example `HTTP 502: target_unreachable` or `HTTP 402: INSUFFICIENT_CREDITS`. The model then decides whether to retry or abandon the sub-task. The server itself does not retry.

Common codes: `INVALID_API_KEY`, `INSUFFICIENT_CREDITS`, `RATE_LIMITED`, `CONCURRENCY_LIMIT`, `product_not_found`, `category_not_found`, `target_unreachable` (retry after 60s or more), `location_unavailable` (Amazon did not accept the `zip_code` right now; retry after 60s or more), `extraction_failed`, `SERVICE_OVERLOADED`. Failed requests cost 0 credits. Full table: [amazonscraperapi.com/docs/guides/errors](https://amazonscraperapi.com/docs/guides/errors).

## Get an API key

[app.amazonscraperapi.com](https://app.amazonscraperapi.com). **1,000 free requests (5,000 credits), one time, no credit card required.** Enough to test every tool this MCP exposes plus a few dozen productive chats.

## Links

- **Website:** https://www.amazonscraperapi.com/
- **Docs:** https://amazonscraperapi.com/docs
- **Pricing:** https://amazonscraperapi.com/pricing
- **Node SDK:** [amazon-scraper-api-sdk](https://www.npmjs.com/package/amazon-scraper-api-sdk) · **Python SDK:** [amazonscraperapi-sdk](https://pypi.org/project/amazonscraperapi-sdk/) · **Go SDK:** [github.com/ChocoData-com/amazon-scraper-api-sdk-go](https://github.com/ChocoData-com/amazon-scraper-api-sdk-go) · **CLI:** [amazon-scraper-api-cli](https://www.npmjs.com/package/amazon-scraper-api-cli)

## License

MIT
