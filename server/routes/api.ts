import express, { type NextFunction, type Request, type Response } from 'express';
import { config } from '../config.ts';
import { getDb } from '../db/database.ts';
import { executeCollectionRun } from '../engine/collector.ts';
import { buildDatasetExport, createDatabaseBackupBuffer, validateAndRestoreDatabase } from '../engine/exporter.ts';
import { inspectPageStructure, type ExtractionConfig } from '../engine/extractor.ts';
import { safeFetch } from '../engine/fetcher.ts';
import {
  getIntegrationStatuses,
  getNotificationPreferences,
  testNotificationProvider,
  type NotificationProvider,
} from '../engine/notifications.ts';
import { getSchedulerStatus } from '../engine/scheduler.ts';
import { validateOutboundUrl, validateUrlSyntax } from '../security/ssrf.ts';
import {
  generateAiText,
  resolveAiRuntime,
  suggestExtractionRulesWithAi,
} from '../engine/ai.ts';

export const STARTER_TEMPLATES = [
  // ========================== JOB WEBSITES & CAREER BOARDS (18) ==========================
  {
    id: 'remoteok_jobs',
    name: 'Remote OK — Global Remote Jobs',
    description: 'Worldwide remote engineering, product, marketing, and support jobs with salary ranges.',
    url: 'https://remoteok.com/api',
    source_type: 'json',
    module_slug: 'job_monitor',
    category_group: 'Jobs & Career',
    scrapes_what: 'Remote job titles, companies, salaries & apply links',
    tags: ['jobs', 'remote', 'worldwide', 'salary', 'tech', 'marketing'],
    extraction_config: {},
  },
  {
    id: 'remotive_jobs',
    name: 'Remotive — Remote Career Board',
    description: 'Curated remote positions across software, design, customer service, finance & writing.',
    url: 'https://remotive.com/api/remote-jobs',
    source_type: 'json',
    module_slug: 'job_monitor',
    category_group: 'Jobs & Career',
    scrapes_what: 'Job roles, company logos, locations & salary details',
    tags: ['jobs', 'remote', 'design', 'support', 'finance', 'software'],
    extraction_config: {},
  },
  {
    id: 'weworkremotely_all',
    name: 'We Work Remotely — All Jobs',
    description: 'One of the largest remote work communities featuring full-time roles from top companies.',
    url: 'https://weworkremotely.com/remote-jobs.rss',
    source_type: 'rss',
    module_slug: 'job_monitor',
    category_group: 'Jobs & Career',
    scrapes_what: 'Latest remote openings across all departments',
    tags: ['jobs', 'remote', 'full-time', 'rss', 'worldwide'],
    extraction_config: {},
  },
  {
    id: 'weworkremotely_dev',
    name: 'We Work Remotely — Software & Programming',
    description: 'Dedicated feed for remote backend, frontend, mobile, DevOps, and AI engineering roles.',
    url: 'https://weworkremotely.com/categories/remote-programming-jobs.rss',
    source_type: 'rss',
    module_slug: 'job_monitor',
    category_group: 'Jobs & Career',
    scrapes_what: 'Programming roles, tech stacks & apply URLs',
    tags: ['jobs', 'programming', 'developer', 'software', 'remote'],
    extraction_config: {},
  },
  {
    id: 'weworkremotely_design',
    name: 'We Work Remotely — Design & UI/UX',
    description: 'Remote product designer, UI/UX, brand design, and illustrator job listings.',
    url: 'https://weworkremotely.com/categories/remote-design-jobs.rss',
    source_type: 'rss',
    module_slug: 'job_monitor',
    category_group: 'Jobs & Career',
    scrapes_what: 'UI/UX design roles & creative studios hiring',
    tags: ['jobs', 'design', 'ui', 'ux', 'creative', 'remote'],
    extraction_config: {},
  },
  {
    id: 'weworkremotely_product',
    name: 'We Work Remotely — Product Management',
    description: 'Remote product manager, project lead, and operations roles worldwide.',
    url: 'https://weworkremotely.com/categories/remote-product-jobs.rss',
    source_type: 'rss',
    module_slug: 'job_monitor',
    category_group: 'Jobs & Career',
    scrapes_what: 'Product manager & project lead openings',
    tags: ['jobs', 'product', 'management', 'remote'],
    extraction_config: {},
  },
  {
    id: 'weworkremotely_support',
    name: 'We Work Remotely — Customer Support',
    description: 'Work-from-home customer success, technical support, and community manager jobs.',
    url: 'https://weworkremotely.com/categories/remote-customer-support-jobs.rss',
    source_type: 'rss',
    module_slug: 'job_monitor',
    category_group: 'Jobs & Career',
    scrapes_what: 'Customer support & success remote openings',
    tags: ['jobs', 'support', 'customer service', 'remote', 'entry level'],
    extraction_config: {},
  },
  {
    id: 'himalayas_jobs',
    name: 'Himalayas — Worldwide Remote Jobs',
    description: 'Clean remote job board with salary bands, timezone filters, and company profiles.',
    url: 'https://himalayas.app/jobs/api?limit=20',
    source_type: 'json',
    module_slug: 'job_monitor',
    category_group: 'Jobs & Career',
    scrapes_what: 'Job roles, salary bands, logos & location rules',
    tags: ['jobs', 'remote', 'salary', 'worldwide', 'company'],
    extraction_config: {},
  },
  {
    id: 'arbeitnow_jobs',
    name: 'Arbeitnow — Europe & Visa-Sponsored Jobs',
    description: 'Tech and business jobs across Europe & remote teams, highlighting visa sponsorship.',
    url: 'https://www.arbeitnow.com/api/job-board-api',
    source_type: 'json',
    module_slug: 'job_monitor',
    category_group: 'Jobs & Career',
    scrapes_what: 'European & remote jobs with location tags',
    tags: ['jobs', 'europe', 'visa', 'tech', 'remote'],
    extraction_config: {},
  },
  {
    id: 'jobicy_remote',
    name: 'Jobicy — International Remote Jobs',
    description: 'Daily remote vacancies across engineering, writing, data, HR, and marketing.',
    url: 'https://jobicy.com/?feed=job_feed',
    source_type: 'rss',
    module_slug: 'job_monitor',
    category_group: 'Jobs & Career',
    scrapes_what: 'Global remote openings & full role summaries',
    tags: ['jobs', 'remote', 'marketing', 'hr', 'writing', 'international'],
    extraction_config: {},
  },
  {
    id: 'realworkfromanywhere_jobs',
    name: 'Real Work From Anywhere',
    description: 'Hand-picked jobs that truly let you work from any country on Earth.',
    url: 'https://www.realworkfromanywhere.com/rss.xml',
    source_type: 'rss',
    module_slug: 'freelance_gigs',
    category_group: 'Jobs & Career',
    scrapes_what: 'Worldwide location-free job openings',
    tags: ['jobs', 'remote', 'anywhere', 'worldwide', 'async'],
    extraction_config: {},
  },
  {
    id: 'nodesk_jobs',
    name: 'NoDesk — Location-Independent Jobs',
    description: 'Curated remote-first roles for digital nomads, writers, engineers, and designers.',
    url: 'https://nodesk.co/remote-jobs/index.xml',
    source_type: 'rss',
    module_slug: 'job_monitor',
    category_group: 'Jobs & Career',
    scrapes_what: 'Remote-first job listings & company links',
    tags: ['jobs', 'remote', 'nomad', 'tech', 'writing'],
    extraction_config: {},
  },
  {
    id: 'authentic_jobs',
    name: 'Authentic Jobs — Creative & Web Roles',
    description: 'Long-running job board for web designers, front-end builders, and creative agencies.',
    url: 'https://authenticjobs.com/?feed=job_feed',
    source_type: 'rss',
    module_slug: 'freelance_gigs',
    category_group: 'Jobs & Career',
    scrapes_what: 'Design, creative & freelance web opportunities',
    tags: ['jobs', 'creative', 'design', 'web', 'freelance'],
    extraction_config: {},
  },
  {
    id: 'python_jobs_rss',
    name: 'Python.org Official Job Board',
    description: 'Official Python Software Foundation job listings for Python, Django & FastAPI roles.',
    url: 'https://www.python.org/jobs/feed/rss/',
    source_type: 'rss',
    module_slug: 'job_monitor',
    category_group: 'Jobs & Career',
    scrapes_what: 'Python developer openings & locations',
    tags: ['jobs', 'python', 'django', 'fastapi', 'backend'],
    extraction_config: {},
  },
  {
    id: 'react_jobs',
    name: 'ReactJobs — Frontend & TypeScript Roles',
    description: 'Dedicated feed for React, Next.js, and TypeScript frontend engineering positions.',
    url: 'https://reactjobs.us/rss',
    source_type: 'rss',
    module_slug: 'job_monitor',
    category_group: 'Jobs & Career',
    scrapes_what: 'React & TypeScript engineering roles',
    tags: ['jobs', 'react', 'typescript', 'frontend', 'javascript'],
    extraction_config: {},
  },
  {
    id: 'vue_jobs',
    name: 'VueJobs — Vue.js Developer Board',
    description: 'Official Vue.js and Nuxt frontend developer jobs around the globe.',
    url: 'https://vuejobs.com/feed',
    source_type: 'rss',
    module_slug: 'job_monitor',
    category_group: 'Jobs & Career',
    scrapes_what: 'Vue.js & Nuxt career postings',
    tags: ['jobs', 'vue', 'nuxt', 'frontend', 'javascript'],
    extraction_config: {},
  },
  {
    id: 'dribbble_jobs',
    name: 'Dribbble — Design & Creative Careers',
    description: 'Product design, brand visual design, and motion graphics roles on Dribbble.',
    url: 'https://www.dribbble.com/jobs.rss',
    source_type: 'rss',
    module_slug: 'job_monitor',
    category_group: 'Jobs & Career',
    scrapes_what: 'Design teams hiring & job descriptions',
    tags: ['jobs', 'design', 'ui', 'brand', 'creative'],
    extraction_config: {},
  },
  {
    id: 'hn_who_is_hiring',
    name: 'Hacker News — Startup Jobs Feed',
    description: 'Live feed of startup engineering, founder, and early-hire job posts from YC & HN.',
    url: 'https://hnrss.org/jobs',
    source_type: 'rss',
    module_slug: 'job_monitor',
    category_group: 'Jobs & Career',
    scrapes_what: 'Startup job postings & founding roles',
    tags: ['jobs', 'startups', 'yc', 'engineering', 'hiring'],
    extraction_config: {},
  },

  // ==================== SCHOLARSHIPS, GRANTS & OPPORTUNITIES (2) ====================
  {
    id: 'scholars4dev',
    name: 'Scholars4Dev — International Scholarships',
    description: 'Updated list of fully funded scholarships, university fellowships, and study abroad grants.',
    url: 'https://www.scholars4dev.com/feed/',
    source_type: 'rss',
    module_slug: 'gov_legal',
    category_group: 'Scholarships & Grants',
    scrapes_what: 'Scholarship deadlines, eligibility & study countries',
    tags: ['scholarships', 'university', 'grants', 'students', 'fellowships'],
    extraction_config: {},
  },
  {
    id: 'opportunities_for_youth',
    name: 'Opportunities For Youth — Grants & Internships',
    description: 'Global internships, leadership fellowships, youth grants, and paid competitions.',
    url: 'https://opportunitiesforyouth.org/feed/',
    source_type: 'rss',
    module_slug: 'gov_legal',
    category_group: 'Scholarships & Grants',
    scrapes_what: 'Internships, fellowships, grants & awards',
    tags: ['internships', 'grants', 'fellowships', 'youth', 'competitions'],
    extraction_config: {},
  },

  // ========================== TECH, AI & DEVELOPER NEWS (12) ==========================
  {
    id: 'hn_frontpage_rss',
    name: 'Hacker News Frontpage',
    description: 'Top community technology discussions, startup launches, and deep technical reads.',
    url: 'https://hnrss.org/frontpage',
    source_type: 'rss',
    module_slug: 'news_aggregator',
    category_group: 'Tech & AI',
    scrapes_what: 'Top trending tech links & discussions',
    tags: ['tech', 'startups', 'programming', 'ai', 'news'],
    extraction_config: {},
  },
  {
    id: 'techcrunch_news',
    name: 'TechCrunch — Startups & AI',
    description: 'Breaking stories on venture funding, AI breakthroughs, startups, and Big Tech.',
    url: 'https://techcrunch.com/feed/',
    source_type: 'rss',
    module_slug: 'news_aggregator',
    category_group: 'Tech & AI',
    scrapes_what: 'Tech articles, photos & startup funding news',
    tags: ['tech', 'startups', 'ai', 'funding', 'business'],
    extraction_config: {},
  },
  {
    id: 'theverge_news',
    name: 'The Verge — Gadgets, AI & Culture',
    description: 'Product reviews, science stories, AI news, and consumer tech guides with rich media.',
    url: 'https://www.theverge.com/rss/index.xml',
    source_type: 'atom',
    module_slug: 'news_aggregator',
    category_group: 'Tech & AI',
    scrapes_what: 'Full articles, reviews, photos & videos',
    tags: ['tech', 'reviews', 'gadgets', 'ai', 'news'],
    extraction_config: {},
  },
  {
    id: 'arstechnica_news',
    name: 'Ars Technica — Deep Tech & Science',
    description: 'In-depth journalism covering computing, security, space, cars, and policy.',
    url: 'https://feeds.arstechnica.com/arstechnica/index',
    source_type: 'rss',
    module_slug: 'news_aggregator',
    category_group: 'Tech & AI',
    scrapes_what: 'In-depth articles, benchmarks & science news',
    tags: ['tech', 'security', 'science', 'hardware', 'news'],
    extraction_config: {},
  },
  {
    id: 'wired_news',
    name: 'WIRED — Innovation & Future',
    description: 'Stories on artificial intelligence, cybersecurity, design, and the future of work.',
    url: 'https://www.wired.com/feed/rss',
    source_type: 'rss',
    module_slug: 'news_aggregator',
    category_group: 'Tech & AI',
    scrapes_what: 'Long-form journalism, images & tech trends',
    tags: ['tech', 'ai', 'security', 'future', 'science'],
    extraction_config: {},
  },
  {
    id: 'huggingface_blog',
    name: 'Hugging Face Blog — Open AI Models',
    description: 'Tutorials, new open-weight LLMs, diffusion models, and machine learning tools.',
    url: 'https://huggingface.co/blog/feed.xml',
    source_type: 'rss',
    module_slug: 'research_monitor',
    category_group: 'Tech & AI',
    scrapes_what: 'AI model guides, weights & code tutorials',
    tags: ['ai', 'llm', 'open source', 'machine learning', 'models'],
    extraction_config: {},
  },
  {
    id: 'openai_blog',
    name: 'OpenAI News & Research',
    description: 'Official announcements, model releases, and AI safety updates from OpenAI.',
    url: 'https://openai.com/blog/rss.xml',
    source_type: 'rss',
    module_slug: 'news_aggregator',
    category_group: 'Tech & AI',
    scrapes_what: 'AI announcements & release summaries',
    tags: ['ai', 'openai', 'chatgpt', 'research', 'models'],
    extraction_config: {},
  },
  {
    id: 'google_blog',
    name: 'Google Official Blog (The Keyword)',
    description: 'Official announcements across AI, Android, Search, Chrome, Workspace & Pixel.',
    url: 'https://blog.google/rss/',
    source_type: 'rss',
    module_slug: 'news_aggregator',
    category_group: 'Tech & AI',
    scrapes_what: 'Google product updates, AI news & images',
    tags: ['google', 'ai', 'gemini', 'android', 'product'],
    extraction_config: {},
  },
  {
    id: 'producthunt_feed',
    name: 'Product Hunt — Daily App Launches',
    description: 'Discover brand-new AI tools, websites, and indie apps launched every single day.',
    url: 'https://www.producthunt.com/feed',
    source_type: 'atom',
    module_slug: 'competitor_monitor',
    category_group: 'Tech & AI',
    scrapes_what: 'Newly launched apps, startups & descriptions',
    tags: ['apps', 'startups', 'launches', 'tools', 'ai'],
    extraction_config: {},
  },
  {
    id: 'devto_feed',
    name: 'DEV Community — Coding Tutorials',
    description: 'Practical programming articles, career advice, and project walkthroughs.',
    url: 'https://dev.to/feed',
    source_type: 'rss',
    module_slug: 'social_monitor',
    category_group: 'Tech & AI',
    scrapes_what: 'Developer articles, tutorials & images',
    tags: ['coding', 'tutorials', 'web', 'career', 'community'],
    extraction_config: {},
  },
  {
    id: 'mdn_blog',
    name: 'MDN Web Docs Blog',
    description: 'Official updates on HTML, CSS, JavaScript, and modern browser web standards.',
    url: 'https://developer.mozilla.org/en-US/blog/rss.xml',
    source_type: 'rss',
    module_slug: 'news_aggregator',
    category_group: 'Tech & AI',
    scrapes_what: 'Web platform tutorials & browser updates',
    tags: ['web', 'css', 'javascript', 'html', 'docs'],
    extraction_config: {},
  },
  {
    id: 'stackoverflow_ts',
    name: 'Stack Overflow — TypeScript Questions',
    description: 'Live stream of newest developer TypeScript questions & solutions.',
    url: 'https://stackoverflow.com/feeds/tag?tagnames=typescript&sort=newest',
    source_type: 'atom',
    module_slug: 'social_monitor',
    category_group: 'Tech & AI',
    scrapes_what: 'Live Q&A threads, code snippets & tags',
    tags: ['typescript', 'coding', 'qa', 'stackoverflow'],
    extraction_config: {},
  },

  // ========================== WORLD NEWS & JOURNALISM (4) ==========================
  {
    id: 'bbc_world_news',
    name: 'BBC News — World Headlines',
    description: 'Trusted 24/7 international news coverage across Africa, Europe, Asia & the Americas.',
    url: 'https://feeds.bbci.co.uk/news/world/rss.xml',
    source_type: 'rss',
    module_slug: 'news_aggregator',
    category_group: 'News & World',
    scrapes_what: 'World headlines, summaries & photos',
    tags: ['news', 'world', 'bbc', 'breaking', 'global'],
    extraction_config: {},
  },
  {
    id: 'bbc_tech_news',
    name: 'BBC News — Technology',
    description: 'Clear, accessible technology and digital society reporting from BBC News.',
    url: 'https://feeds.bbci.co.uk/news/technology/rss.xml',
    source_type: 'rss',
    module_slug: 'news_aggregator',
    category_group: 'News & World',
    scrapes_what: 'Easy-to-read tech stories & thumbnails',
    tags: ['news', 'technology', 'bbc', 'society'],
    extraction_config: {},
  },
  {
    id: 'nytimes_home',
    name: 'The New York Times — Top Stories',
    description: 'Front-page national, world, business, and health reporting from NYT.',
    url: 'https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml',
    source_type: 'rss',
    module_slug: 'news_aggregator',
    category_group: 'News & World',
    scrapes_what: 'Top front-page stories, authors & photos',
    tags: ['news', 'world', 'nytimes', 'business', 'politics'],
    extraction_config: {},
  },
  {
    id: 'guardian_world',
    name: 'The Guardian — World News',
    description: 'Open-access global journalism covering climate, economics, and world events.',
    url: 'https://www.theguardian.com/world/rss',
    source_type: 'rss',
    module_slug: 'news_aggregator',
    category_group: 'News & World',
    scrapes_what: 'Full international news articles & images',
    tags: ['news', 'world', 'climate', 'guardian', 'global'],
    extraction_config: {},
  },

  // ========================== RESEARCH, SCIENCE & KNOWLEDGE (5) ==========================
  {
    id: 'nasa_breaking',
    name: 'NASA Breaking Space News',
    description: 'Official NASA mission launches, James Webb images, and space discoveries.',
    url: 'https://www.nasa.gov/rss/dyn/breaking_news.rss',
    source_type: 'rss',
    module_slug: 'research_monitor',
    category_group: 'Research & Science',
    scrapes_what: 'Space mission stories & high-res NASA images',
    tags: ['space', 'nasa', 'science', 'astronomy', 'images'],
    extraction_config: {},
  },
  {
    id: 'sciencedaily_all',
    name: 'ScienceDaily — Top Science News',
    description: 'Daily summaries of university breakthroughs in medicine, AI, physics & climate.',
    url: 'https://www.sciencedaily.com/rss/all.xml',
    source_type: 'rss',
    module_slug: 'research_monitor',
    category_group: 'Research & Science',
    scrapes_what: 'Readable science summaries from universities',
    tags: ['science', 'medicine', 'health', 'research', 'physics'],
    extraction_config: {},
  },
  {
    id: 'nature_journal',
    name: 'Nature — Scientific Journal',
    description: 'Leading peer-reviewed discoveries across biology, chemistry, climate & physics.',
    url: 'https://www.nature.com/nature.rss',
    source_type: 'rss',
    module_slug: 'research_monitor',
    category_group: 'Research & Science',
    scrapes_what: 'New scientific papers & editorial summaries',
    tags: ['science', 'journal', 'nature', 'biology', 'papers'],
    extraction_config: {},
  },
  {
    id: 'arxiv_ml_rss',
    name: 'arXiv Machine Learning (cs.LG)',
    description: 'Latest open-access machine learning and AI research preprints published daily.',
    url: 'https://export.arxiv.org/rss/cs.LG',
    source_type: 'rss',
    module_slug: 'research_monitor',
    category_group: 'Research & Science',
    scrapes_what: 'Research paper titles, abstracts & authors',
    tags: ['ai', 'machine learning', 'arxiv', 'papers', 'research'],
    extraction_config: {},
  },
  {
    id: 'wikipedia_featured',
    name: 'Wikipedia Featured Articles',
    description: 'Daily hand-picked encyclopedia deep dives vetted for accuracy and clarity.',
    url: 'https://en.wikipedia.org/w/api.php?action=featuredfeed&feed=featured&feedformat=atom',
    source_type: 'atom',
    module_slug: 'research_monitor',
    category_group: 'Research & Science',
    scrapes_what: 'Curated history, science & culture articles',
    tags: ['education', 'wikipedia', 'history', 'learning', 'knowledge'],
    extraction_config: {},
  },

  // ========================== SHOPPING, DEALS & MARKETS (6) ==========================
  {
    id: 'coingecko_markets',
    name: 'CoinGecko — Top 20 Crypto Prices',
    description: 'Live Bitcoin, Ethereum, Solana & top 20 cryptocurrency prices and 24h changes.',
    url: 'https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=20&page=1',
    source_type: 'json',
    module_slug: 'crypto_stocks',
    category_group: 'Finance & Markets',
    scrapes_what: 'Live coin prices ($), icons & 24h % changes',
    tags: ['crypto', 'bitcoin', 'ethereum', 'prices', 'markets', 'finance'],
    extraction_config: {},
  },
  {
    id: 'cointelegraph_news',
    name: 'Cointelegraph — Crypto & Fintech',
    description: 'Market updates, blockchain news, and digital finance trends.',
    url: 'https://cointelegraph.com/rss',
    source_type: 'rss',
    module_slug: 'crypto_stocks',
    category_group: 'Finance & Markets',
    scrapes_what: 'Crypto market reports, photos & headlines',
    tags: ['crypto', 'finance', 'bitcoin', 'markets', 'news'],
    extraction_config: {},
  },
  {
    id: '9to5toys_deals',
    name: '9to5Toys — Tech & Gadget Deals',
    description: 'Daily price drops on laptops, headphones, Apple gear, monitors & gaming.',
    url: 'https://9to5toys.com/feed/',
    source_type: 'rss',
    module_slug: 'deals_coupons',
    category_group: 'Shopping & Deals',
    scrapes_what: 'Gadget discounts, sale prices & product photos',
    tags: ['deals', 'shopping', 'discounts', 'apple', 'tech', 'gadgets'],
    extraction_config: {},
  },
  {
    id: 'dealnews_drops',
    name: 'DealNews — Daily Store Price Drops',
    description: 'Verified store bargains across electronics, home essentials, clothing & travel.',
    url: 'https://dealnews.com/rss/',
    source_type: 'rss',
    module_slug: 'deals_coupons',
    category_group: 'Shopping & Deals',
    scrapes_what: 'Store deals, prices & coupon alerts',
    tags: ['deals', 'coupons', 'shopping', 'discounts', 'savings'],
    extraction_config: {},
  },
  {
    id: 'books_price_demo',
    name: 'Books to Scrape — Single Product Watch',
    description: 'Sample online store item for testing instant price-drop & stock tracking.',
    url: 'https://books.toscrape.com/catalogue/a-light-in-the-attic_1000/index.html',
    source_type: 'html',
    module_slug: 'price_tracker',
    category_group: 'Shopping & Deals',
    scrapes_what: 'Product title, price ($), stock count & cover',
    tags: ['shopping', 'price', 'books', 'demo', 'stock'],
    extraction_config: {
      fields: [
        { field: 'title', selector: '.product_main h1', attribute: 'text' },
        { field: 'price', selector: '.price_color', attribute: 'text' },
        { field: 'availability', selector: '.instock.availability', attribute: 'text' },
        { field: 'image', selector: '.item.active img', attribute: 'src' },
      ],
    },
  },
  {
    id: 'books_catalog_grid',
    name: 'Books to Scrape — Full Store Grid',
    description: 'Multi-item bookstore catalog showing 20 products, prices & cover photos at once.',
    url: 'https://books.toscrape.com/',
    source_type: 'html_list',
    module_slug: 'price_tracker',
    category_group: 'Shopping & Deals',
    scrapes_what: '20 book titles, prices, stock badges & covers',
    tags: ['shopping', 'catalog', 'grid', 'books', 'prices'],
    extraction_config: {},
  },

  // ========================== SOFTWARE RELEASES & UPDATES (5) ==========================
  {
    id: 'ollama_releases_atom',
    name: 'Ollama Local AI Releases',
    description: 'Track new versions of Ollama to run local AI models offline on your computer.',
    url: 'https://github.com/ollama/ollama/releases.atom',
    source_type: 'atom',
    module_slug: 'software_releases',
    category_group: 'Software Updates',
    scrapes_what: 'Version numbers, AI model support & changelogs',
    tags: ['ai', 'ollama', 'local', 'releases', 'github'],
    extraction_config: {},
  },
  {
    id: 'nodejs_releases_atom',
    name: 'Node.js Official Releases',
    description: 'Security patches, LTS milestones, and performance releases for Node.js.',
    url: 'https://github.com/nodejs/node/releases.atom',
    source_type: 'atom',
    module_slug: 'software_releases',
    category_group: 'Software Updates',
    scrapes_what: 'Node.js versions & release changelogs',
    tags: ['nodejs', 'javascript', 'releases', 'security', 'github'],
    extraction_config: {},
  },
  {
    id: 'react_releases_atom',
    name: 'React Official Releases',
    description: 'Official React framework release notes, fixes, and new UI features.',
    url: 'https://github.com/facebook/react/releases.atom',
    source_type: 'atom',
    module_slug: 'software_releases',
    category_group: 'Software Updates',
    scrapes_what: 'React versions & release highlights',
    tags: ['react', 'frontend', 'releases', 'github'],
    extraction_config: {},
  },
  {
    id: 'python_releases_atom',
    name: 'Python Language Releases',
    description: 'Official CPython releases, new Python syntax updates, and bugfix changelogs.',
    url: 'https://github.com/python/cpython/releases.atom',
    source_type: 'atom',
    module_slug: 'software_releases',
    category_group: 'Software Updates',
    scrapes_what: 'Python releases & release notes',
    tags: ['python', 'releases', 'github', 'changelog'],
    extraction_config: {},
  },
  {
    id: 'fastapi_releases_atom',
    name: 'FastAPI Framework Releases',
    description: 'Official FastAPI Python API framework releases and performance improvements.',
    url: 'https://github.com/fastapi/fastapi/releases.atom',
    source_type: 'atom',
    module_slug: 'software_releases',
    category_group: 'Software Updates',
    scrapes_what: 'FastAPI versions & release notes',
    tags: ['fastapi', 'python', 'api', 'releases', 'github'],
    extraction_config: {},
  },
];

// Simple in-memory rate limiter for test/fetch endpoints
const rateLimitMap = new Map<string, { count: number; windowStart: number }>();
function checkRateLimit(key: string, maxRequests = 30, windowMs = 60_000): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(key);
  if (!entry || now - entry.windowStart > windowMs) {
    rateLimitMap.set(key, { count: 1, windowStart: now });
    return true;
  }
  if (entry.count >= maxRequests) return false;
  entry.count += 1;
  return true;
}

function parseJsonSafe<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => unknown | Promise<unknown>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function parsePositiveId(raw: string): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export function createApiRouter() {
  const router = express.Router();

  router.get('/health', (_req: Request, res: Response) => {
    const db = getDb();
    const row = db.prepare(`SELECT COUNT(*) AS count FROM modules`).get() as { count: number };
    res.json({
      status: 'ok',
      platform: 'OMNIRADAR',
      auth_mode: config.authMode,
      database: 'sqlite',
      modules_loaded: row.count,
      scheduler: getSchedulerStatus(),
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/modules', (_req: Request, res: Response) => {
    const db = getDb();
    const modules = db.prepare(`SELECT * FROM modules ORDER BY rowid ASC`).all() as Array<Record<string, any>>;
    res.json({
      modules: modules.map((m) => ({
        ...m,
        default_fields: parseJsonSafe<string[]>(m.default_fields_json, []),
      })),
    });
  });

  router.get('/starter-templates', (_req: Request, res: Response) => {
    res.json({ templates: STARTER_TEMPLATES });
  });

  router.get('/overview', (_req: Request, res: Response) => {
    const db = getDb();
    const counts = db
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM sources WHERE status = 'active') AS activeSources,
           (SELECT COUNT(*) FROM sources) AS totalSources,
           (SELECT COUNT(*) FROM monitoring_tasks WHERE is_active = 1) AS activeTasks,
           (SELECT COUNT(*) FROM collection_runs WHERE status IN ('completed', 'partially_completed')) AS successfulRuns,
           (SELECT COUNT(*) FROM collection_runs WHERE status = 'failed') AS failedRuns,
           (SELECT COUNT(*) FROM collected_items) AS totalItems,
           (SELECT COUNT(*) FROM change_events) AS totalChanges,
           (SELECT COUNT(*) FROM notifications WHERE is_read = 0) AS unreadNotifications`
      )
      .get() as {
      activeSources: number;
      totalSources: number;
      activeTasks: number;
      successfulRuns: number;
      failedRuns: number;
      totalItems: number;
      totalChanges: number;
      unreadNotifications: number;
    };

    const {
      activeSources,
      totalSources,
      activeTasks,
      successfulRuns,
      failedRuns,
      totalItems,
      totalChanges,
      unreadNotifications,
    } = counts;

    const totalRuns = successfulRuns + failedRuns;
    const successRate = totalRuns > 0 ? Number(((successfulRuns / totalRuns) * 100).toFixed(1)) : null;

    const recentRuns = db
      .prepare(
        `SELECT r.*, s.name AS source_name
         FROM collection_runs r
         LEFT JOIN sources s ON s.id = r.source_id
         ORDER BY r.started_at DESC LIMIT 8`
      )
      .all();

    const recentChanges = db
      .prepare(
        `SELECT c.*, s.name AS source_name, ci.title AS item_title, ci.canonical_url AS item_url
         FROM change_events c
         LEFT JOIN sources s ON s.id = c.source_id
         LEFT JOIN collected_items ci ON ci.id = c.item_id
         ORDER BY c.detected_at DESC LIMIT 8`
      )
      .all();

    const recentPriceChanges = db
      .prepare(
        `SELECT ph.*, ci.title AS item_title, s.name AS source_name
         FROM price_history ph
         JOIN collected_items ci ON ci.id = ph.item_id
         JOIN sources s ON s.id = ph.source_id
         WHERE ph.previous_price IS NOT NULL
         ORDER BY ph.observed_at DESC LIMIT 6`
      )
      .all();

    const recentJobsRaw = db
      .prepare(
        `SELECT ci.*, s.name AS source_name
         FROM collected_items ci
         JOIN sources s ON s.id = ci.source_id
         WHERE ci.module_slug IN ('job_monitor', 'freelance_gigs')
         ORDER BY ci.first_seen_at DESC LIMIT 6`
      )
      .all() as Array<Record<string, any>>;

    const recentArticlesRaw = db
      .prepare(
        `SELECT ci.*, s.name AS source_name
         FROM collected_items ci
         JOIN sources s ON s.id = ci.source_id
         WHERE ci.module_slug IN ('news_aggregator', 'research_monitor', 'social_monitor', 'software_releases', 'events_tickets', 'gov_legal')
         ORDER BY ci.first_seen_at DESC LIMIT 6`
      )
      .all() as Array<Record<string, any>>;

    const sourcesHealthRaw = db
      .prepare(
        `SELECT s.*,
                (SELECT COUNT(*) FROM collected_items ci WHERE ci.source_id = s.id) AS item_count,
                (SELECT COUNT(*) FROM monitoring_tasks mt WHERE mt.source_id = s.id AND mt.is_active = 1) AS active_task_count,
                (SELECT ci.normalized_data FROM collected_items ci WHERE ci.source_id = s.id ORDER BY ci.last_seen_at DESC LIMIT 1) AS latest_item_data
         FROM sources s ORDER BY s.updated_at DESC LIMIT 50`
      )
      .all() as Array<Record<string, any>>;

    const sourcesHealth = sourcesHealthRaw.map((src) => {
      const latestData = parseJsonSafe<Record<string, any>>(src.latest_item_data, {});
      const { latest_item_data: _ignored, ...rest } = src;
      return {
        ...rest,
        extraction_config: parseJsonSafe(src.extraction_config, {}),
        ignored_selectors: parseJsonSafe(src.ignored_selectors, []),
        preview_image:
          (typeof latestData.image_url === 'string' && latestData.image_url) ||
          (Array.isArray(latestData.media_images) && latestData.media_images[0]) ||
          null,
        favicon_url: (typeof latestData.favicon_url === 'string' && latestData.favicon_url) || null,
      };
    });

    const recentJobs = recentJobsRaw.map((j) => ({
      ...j,
      normalized_data: parseJsonSafe(j.normalized_data, {}),
    }));

    const recentArticles = recentArticlesRaw.map((a) => ({
      ...a,
      normalized_data: parseJsonSafe(a.normalized_data, {}),
    }));

    const upcomingTasks = db
      .prepare(
        `SELECT t.*, s.name AS source_name
         FROM monitoring_tasks t
         JOIN sources s ON s.id = t.source_id
         WHERE t.is_active = 1
         ORDER BY COALESCE(t.next_run_at, '9999') ASC LIMIT 6`
      )
      .all();

    res.json({
      stats: {
        activeSources,
        totalSources,
        activeTasks,
        successfulRuns,
        failedRuns,
        successRate,
        totalItems,
        totalChanges,
        unreadNotifications,
      },
      scheduler: getSchedulerStatus(),
      recentRuns,
      recentChanges,
      recentPriceChanges,
      recentJobs,
      recentArticles,
      sourcesHealth,
      upcomingTasks,
    });
  });

  // Safe backend source testing & visual rule inspector
  router.post(
    '/sources/test',
    asyncHandler(async (req: Request, res: Response) => {
      if (!checkRateLimit(`test:${req.ip}`, 25, 60_000)) {
        res.status(429).json({ error: 'Too many link checks right now. Please wait a minute.' });
        return;
      }

      const { url, source_type = 'auto', module_slug = 'custom_monitor', extraction_config = {}, respect_robots = true } =
        req.body || {};

      const syntax = validateUrlSyntax(url);
      if (!syntax.valid) {
        res.status(400).json({ ok: false, error: syntax.reason });
        return;
      }

      const fetchRes = await safeFetch(url, {
        respectRobots: Boolean(respect_robots),
        timeoutMs: 9000,
        maxRetries: 1,
        skipDomainDelay: true,
      });
      if (!fetchRes.ok) {
        res.status(422).json({
          ok: false,
          error: fetchRes.errorMessage,
          errorCategory: fetchRes.errorCategory,
          suggestion: fetchRes.suggestion,
          status: fetchRes.status,
        });
        return;
      }

      const inspection = inspectPageStructure(
        fetchRes.body,
        fetchRes.contentType,
        fetchRes.finalUrl,
        source_type,
        module_slug,
        extraction_config as ExtractionConfig
      );

      res.json({
        ok: true,
        finalUrl: fetchRes.finalUrl,
        httpStatus: fetchRes.status,
        contentType: fetchRes.contentType,
        elapsedMs: fetchRes.elapsedMs,
        inspection,
      });
    })
  );

  router.get('/sources', (req: Request, res: Response) => {
    const db = getDb();
    const moduleSlug = req.query.module ? String(req.query.module) : '';
    const clauses = ['1=1'];
    const params: string[] = [];
    if (moduleSlug) {
      clauses.push('s.module_slug = ?');
      params.push(moduleSlug);
    }

    const rows = db
      .prepare(
        `SELECT s.*,
                (SELECT COUNT(*) FROM collected_items ci WHERE ci.source_id = s.id) AS item_count,
                (SELECT COUNT(*) FROM monitoring_tasks mt WHERE mt.source_id = s.id AND mt.is_active = 1) AS active_task_count
         FROM sources s
         WHERE ${clauses.join(' AND ')}
         ORDER BY s.created_at DESC`
      )
      .all(...params) as Array<Record<string, any>>;

    res.json({
      sources: rows.map((r) => ({
        ...r,
        extraction_config: parseJsonSafe(r.extraction_config, {}),
        ignored_selectors: parseJsonSafe(r.ignored_selectors, []),
      })),
    });
  });

  router.post(
    '/sources',
    asyncHandler(async (req: Request, res: Response) => {
      const db = getDb();
      const {
        name,
        description = '',
        url,
        source_type = 'auto',
        module_slug = 'custom_monitor',
        respect_robots = true,
        extraction_config = {},
        ignored_selectors = [],
        create_task = true,
        interval_minutes = 60,
        condition_config = {},
        notification_channels = ['in_app'],
        run_immediately = true,
      } = req.body || {};

      if (!name || !String(name).trim()) {
        res.status(400).json({ error: 'Please give this website a short name.' });
        return;
      }

      const validCheck = await validateOutboundUrl(url);
      if (!validCheck.valid || !validCheck.normalizedUrl) {
        res.status(400).json({ error: validCheck.reason || 'Invalid or blocked website link.' });
        return;
      }

      const validTypes = new Set([
        'auto',
        'html',
        'html_list',
        'html_table',
        'rss',
        'atom',
        'sitemap',
        'json',
        'api',
        'browser',
      ]);
      if (!validTypes.has(source_type)) {
        res.status(400).json({ error: `Unsupported format "${source_type}".` });
        return;
      }

      const modExists = db.prepare(`SELECT slug FROM modules WHERE slug = ?`).get(module_slug);
      if (!modExists) {
        res.status(400).json({ error: `Unknown category "${module_slug}".` });
        return;
      }

      const now = new Date().toISOString();
      const safeInterval = Math.max(config.minIntervalMinutes, Number(interval_minutes) || 60);

      const ins = db
        .prepare(
          `INSERT INTO sources (user_id, name, description, url, source_type, module_slug, status, health_status, respect_robots, extraction_config, ignored_selectors, created_at, updated_at)
           VALUES (1, ?, ?, ?, ?, ?, 'active', 'unknown', ?, ?, ?, ?, ?)`
        )
        .run(
          String(name).trim(),
          String(description).trim(),
          validCheck.normalizedUrl,
          source_type,
          module_slug,
          respect_robots ? 1 : 0,
          JSON.stringify(extraction_config || {}),
          JSON.stringify(Array.isArray(ignored_selectors) ? ignored_selectors : []),
          now,
          now
        );

      const sourceId = Number(ins.lastInsertRowid);
      let taskId: number | null = null;

      if (create_task) {
        const nextRunAt = new Date(Date.now() + safeInterval * 60 * 1000).toISOString();
        const taskIns = db
          .prepare(
            `INSERT INTO monitoring_tasks (user_id, source_id, module_slug, name, description, interval_minutes, is_active, condition_config, notification_channels, next_run_at, created_at, updated_at)
             VALUES (1, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`
          )
          .run(
            sourceId,
            module_slug,
            `${String(name).trim()} Monitor`,
            String(description).trim(),
            safeInterval,
            JSON.stringify(condition_config || {}),
            JSON.stringify(Array.isArray(notification_channels) ? notification_channels : ['in_app']),
            nextRunAt,
            now,
            now
          );
        taskId = Number(taskIns.lastInsertRowid);
      }

      let initialRun = null;
      if (run_immediately) {
        try {
          initialRun = await executeCollectionRun({
            sourceId,
            taskId,
            triggerType: 'manual',
            fetchOptions: {
              timeoutMs: 8000,
              maxRetries: 0,
              skipDomainDelay: true,
            },
          });
        } catch (err) {
          initialRun = { status: 'failed', errorMessage: err instanceof Error ? err.message : 'Initial check could not run' };
        }
      }

      const created = db.prepare(`SELECT * FROM sources WHERE id = ?`).get(sourceId) as Record<string, any>;
      res.status(201).json({
        source: {
          ...created,
          extraction_config: parseJsonSafe(created.extraction_config, {}),
          ignored_selectors: parseJsonSafe(created.ignored_selectors, []),
        },
        taskId,
        initialRun,
      });
    })
  );

  router.get('/sources/:id', (req: Request, res: Response) => {
    const db = getDb();
    const id = parsePositiveId(String(req.params.id));
    if (!id) {
      res.status(400).json({ error: 'Invalid website ID.' });
      return;
    }
    const source = db.prepare(`SELECT * FROM sources WHERE id = ?`).get(id) as Record<string, any> | undefined;
    if (!source) {
      res.status(404).json({ error: 'Website not found.' });
      return;
    }
    const runs = db
      .prepare(`SELECT * FROM collection_runs WHERE source_id = ? ORDER BY started_at DESC LIMIT 20`)
      .all(id);
    const tasks = db.prepare(`SELECT * FROM monitoring_tasks WHERE source_id = ?`).all(id) as Array<Record<string, any>>;
    res.json({
      source: {
        ...source,
        extraction_config: parseJsonSafe(source.extraction_config, {}),
        ignored_selectors: parseJsonSafe(source.ignored_selectors, []),
      },
      runs,
      tasks: tasks.map((t) => ({
        ...t,
        condition_config: parseJsonSafe(t.condition_config, {}),
        notification_channels: parseJsonSafe(t.notification_channels, ['in_app']),
      })),
    });
  });

  // First-priority website spotlight data (content, images, videos, audio, changes, runs)
  router.get('/sources/:id/spotlight', (req: Request, res: Response) => {
    const db = getDb();
    const id = parsePositiveId(String(req.params.id));
    if (!id) {
      res.status(400).json({ error: 'Invalid website ID.' });
      return;
    }
    const source = db
      .prepare(
        `SELECT s.*,
                (SELECT COUNT(*) FROM collected_items ci WHERE ci.source_id = s.id) AS item_count,
                (SELECT COUNT(*) FROM monitoring_tasks mt WHERE mt.source_id = s.id AND mt.is_active = 1) AS active_task_count
         FROM sources s WHERE s.id = ?`
      )
      .get(id) as Record<string, any> | undefined;
    if (!source) {
      res.status(404).json({ error: 'Website not found.' });
      return;
    }

    const tasks = db.prepare(`SELECT * FROM monitoring_tasks WHERE source_id = ?`).all(id) as Array<Record<string, any>>;
    const recentRuns = db
      .prepare(`SELECT * FROM collection_runs WHERE source_id = ? ORDER BY started_at DESC LIMIT 10`)
      .all(id);
    const itemsRaw = db
      .prepare(
        `SELECT ci.*, s.name AS source_name
         FROM collected_items ci
         LEFT JOIN sources s ON s.id = ci.source_id
         WHERE ci.source_id = ?
         ORDER BY ci.last_seen_at DESC, ci.id DESC
         LIMIT 50`
      )
      .all(id) as Array<Record<string, any>>;
    const changesRaw = db
      .prepare(
        `SELECT c.*, s.name AS source_name, ci.title AS item_title, ci.canonical_url AS item_url
         FROM change_events c
         LEFT JOIN sources s ON s.id = c.source_id
         LEFT JOIN collected_items ci ON ci.id = c.item_id
         WHERE c.source_id = ?
         ORDER BY c.detected_at DESC
         LIMIT 20`
      )
      .all(id) as Array<Record<string, any>>;

    const items: Array<Record<string, any>> = itemsRaw.map((item) => ({
      ...item,
      normalized_data: parseJsonSafe<Record<string, any>>(item.normalized_data, {}),
    }));

    const seenImages = new Set<string>();
    const seenVideos = new Set<string>();
    const seenAudio = new Set<string>();
    const images: Array<{ url: string; itemTitle: string; itemUrl: string }> = [];
    const videos: Array<{
      url: string;
      kind: 'video' | 'embed';
      poster?: string;
      title?: string;
      itemTitle: string;
      itemUrl: string;
    }> = [];
    const audio: Array<{ url: string; itemTitle: string; itemUrl: string }> = [];

    for (const it of items) {
      const nd = it.normalized_data || {};
      const candImages: string[] = [];
      if (typeof nd.image_url === 'string' && nd.image_url) candImages.push(nd.image_url);
      if (Array.isArray(nd.media_images)) {
        for (const u of nd.media_images) {
          if (typeof u === 'string' && u) candImages.push(u);
        }
      }
      for (const imgUrl of candImages) {
        if (!seenImages.has(imgUrl)) {
          seenImages.add(imgUrl);
          images.push({ url: imgUrl, itemTitle: it.title, itemUrl: it.canonical_url });
        }
      }

      if (Array.isArray(nd.media_videos)) {
        for (const v of nd.media_videos) {
          if (v && typeof v.url === 'string' && !seenVideos.has(v.url)) {
            seenVideos.add(v.url);
            videos.push({
              url: v.url,
              kind: v.kind === 'embed' ? 'embed' : 'video',
              poster: typeof v.poster === 'string' ? v.poster : undefined,
              title: typeof v.title === 'string' ? v.title : it.title,
              itemTitle: it.title,
              itemUrl: it.canonical_url,
            });
          }
        }
      }

      if (Array.isArray(nd.media_audio)) {
        for (const aUrl of nd.media_audio) {
          if (typeof aUrl === 'string' && aUrl && !seenAudio.has(aUrl)) {
            seenAudio.add(aUrl);
            audio.push({ url: aUrl, itemTitle: it.title, itemUrl: it.canonical_url });
          }
        }
      }
    }

    res.json({
      source: {
        ...source,
        extraction_config: parseJsonSafe(source.extraction_config, {}),
        ignored_selectors: parseJsonSafe(source.ignored_selectors, []),
      },
      tasks: tasks.map((t) => ({
        ...t,
        condition_config: parseJsonSafe(t.condition_config, {}),
        notification_channels: parseJsonSafe(t.notification_channels, ['in_app']),
      })),
      recentRuns,
      items,
      recentChanges: changesRaw.map((c) => ({
        ...c,
        diff_details: parseJsonSafe(c.diff_details, {}),
      })),
      media: {
        images,
        videos,
        audio,
      },
    });
  });

  router.patch(
    '/sources/:id',
    asyncHandler(async (req: Request, res: Response) => {
      const db = getDb();
      const id = parsePositiveId(String(req.params.id));
      if (!id) {
        res.status(400).json({ error: 'Invalid website ID.' });
        return;
      }
      const existing = db.prepare(`SELECT * FROM sources WHERE id = ?`).get(id) as Record<string, any> | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Website not found.' });
        return;
      }

    const body = req.body || {};
    let nextUrl = existing.url;
    if (body.url && body.url !== existing.url) {
      const check = await validateOutboundUrl(body.url);
      if (!check.valid || !check.normalizedUrl) {
        res.status(400).json({ error: check.reason || 'Invalid URL' });
        return;
      }
      nextUrl = check.normalizedUrl;
    }

      if (body.source_type !== undefined) {
        const validTypes = new Set([
          'auto',
          'html',
          'html_list',
          'html_table',
          'rss',
          'atom',
          'sitemap',
          'json',
          'api',
          'browser',
        ]);
        if (!validTypes.has(body.source_type)) {
          res.status(400).json({ error: `Unsupported format "${body.source_type}".` });
          return;
        }
      }
      if (body.module_slug !== undefined) {
        const modExists = db.prepare(`SELECT slug FROM modules WHERE slug = ?`).get(body.module_slug);
        if (!modExists) {
          res.status(400).json({ error: `Unknown category "${body.module_slug}".` });
          return;
        }
      }

      const now = new Date().toISOString();
    db.prepare(
      `UPDATE sources
       SET name = ?, description = ?, url = ?, source_type = ?, module_slug = ?, respect_robots = ?,
           extraction_config = ?, ignored_selectors = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      body.name ?? existing.name,
      body.description ?? existing.description,
      nextUrl,
      body.source_type ?? existing.source_type,
      body.module_slug ?? existing.module_slug,
      body.respect_robots !== undefined ? (body.respect_robots ? 1 : 0) : existing.respect_robots,
      body.extraction_config !== undefined
        ? JSON.stringify(body.extraction_config)
        : existing.extraction_config,
      body.ignored_selectors !== undefined
        ? JSON.stringify(body.ignored_selectors)
        : existing.ignored_selectors,
      now,
      id
    );

      const updated = db.prepare(`SELECT * FROM sources WHERE id = ?`).get(id) as Record<string, any>;
      res.json({
        source: {
          ...updated,
          extraction_config: parseJsonSafe(updated.extraction_config, {}),
          ignored_selectors: parseJsonSafe(updated.ignored_selectors, []),
        },
      });
    })
  );

  router.delete('/sources/:id', (req: Request, res: Response) => {
    const db = getDb();
    const id = Number(req.params.id);
    const info = db.prepare(`DELETE FROM sources WHERE id = ?`).run(id);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Source not found.' });
      return;
    }
    res.json({ deleted: true, id });
  });

  router.post('/sources/:id/pause', (req: Request, res: Response) => {
    const db = getDb();
    const id = Number(req.params.id);
    const now = new Date().toISOString();
    db.prepare(`UPDATE sources SET status = 'paused', updated_at = ? WHERE id = ?`).run(now, id);
    db.prepare(`UPDATE monitoring_tasks SET is_active = 0, updated_at = ? WHERE source_id = ?`).run(now, id);
    res.json({ status: 'paused', id });
  });

  router.post('/sources/:id/resume', (req: Request, res: Response) => {
    const db = getDb();
    const id = Number(req.params.id);
    const now = new Date().toISOString();
    db.prepare(`UPDATE sources SET status = 'active', updated_at = ? WHERE id = ?`).run(now, id);
    db.prepare(`UPDATE monitoring_tasks SET is_active = 1, updated_at = ? WHERE source_id = ?`).run(now, id);
    res.json({ status: 'active', id });
  });

  router.post(
    '/sources/:id/collect',
    asyncHandler(async (req: Request, res: Response) => {
      const db = getDb();
      const sourceId = parsePositiveId(String(req.params.id));
      if (!sourceId) {
        res.status(400).json({ error: 'Invalid website ID.' });
        return;
      }
      const task = db
        .prepare(`SELECT id FROM monitoring_tasks WHERE source_id = ? ORDER BY id ASC LIMIT 1`)
        .get(sourceId) as { id: number } | undefined;

      try {
        const summary = await executeCollectionRun({
          sourceId,
          taskId: task?.id ?? null,
          triggerType: 'manual',
        });
        res.json({ run: summary });
      } catch (err) {
        res.status(409).json({ error: err instanceof Error ? err.message : 'Check could not start right now.' });
      }
    })
  );

  // Monitoring Tasks
  router.get('/tasks', (_req: Request, res: Response) => {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT t.*, s.name AS source_name, s.url AS source_url, s.health_status AS source_health
         FROM monitoring_tasks t
         JOIN sources s ON s.id = t.source_id
         ORDER BY t.created_at DESC`
      )
      .all() as Array<Record<string, any>>;

    res.json({
      tasks: rows.map((r) => ({
        ...r,
        condition_config: parseJsonSafe(r.condition_config, {}),
        notification_channels: parseJsonSafe(r.notification_channels, ['in_app']),
      })),
    });
  });

  router.post('/tasks', (req: Request, res: Response) => {
    const db = getDb();
    const {
      source_id,
      name,
      description = '',
      interval_minutes = 60,
      condition_config = {},
      notification_channels = ['in_app'],
    } = req.body || {};

    const source = db.prepare(`SELECT * FROM sources WHERE id = ?`).get(Number(source_id)) as
      | Record<string, any>
      | undefined;
    if (!source) {
      res.status(404).json({ error: 'Selected source does not exist.' });
      return;
    }

    const safeInterval = Math.max(config.minIntervalMinutes, Number(interval_minutes) || 60);
    const now = new Date().toISOString();
    const nextRunAt = new Date(Date.now() + safeInterval * 60 * 1000).toISOString();

    const ins = db
      .prepare(
        `INSERT INTO monitoring_tasks (user_id, source_id, module_slug, name, description, interval_minutes, is_active, condition_config, notification_channels, next_run_at, created_at, updated_at)
         VALUES (1, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`
      )
      .run(
        source.id,
        source.module_slug,
        String(name || `${source.name} Task`).trim(),
        String(description).trim(),
        safeInterval,
        JSON.stringify(condition_config || {}),
        JSON.stringify(Array.isArray(notification_channels) ? notification_channels : ['in_app']),
        nextRunAt,
        now,
        now
      );

    const created = db
      .prepare(`SELECT * FROM monitoring_tasks WHERE id = ?`)
      .get(Number(ins.lastInsertRowid));
    res.status(201).json({ task: created });
  });

  router.patch('/tasks/:id', (req: Request, res: Response) => {
    const db = getDb();
    const id = Number(req.params.id);
    const existing = db.prepare(`SELECT * FROM monitoring_tasks WHERE id = ?`).get(id) as
      | Record<string, any>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    const body = req.body || {};
    const safeInterval =
      body.interval_minutes !== undefined
        ? Math.max(config.minIntervalMinutes, Number(body.interval_minutes))
        : existing.interval_minutes;

    db.prepare(
      `UPDATE monitoring_tasks
       SET name = ?, description = ?, interval_minutes = ?, condition_config = ?, notification_channels = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      body.name ?? existing.name,
      body.description ?? existing.description,
      safeInterval,
      body.condition_config ? JSON.stringify(body.condition_config) : existing.condition_config,
      body.notification_channels
        ? JSON.stringify(body.notification_channels)
        : existing.notification_channels,
      new Date().toISOString(),
      id
    );
    res.json({ task: db.prepare(`SELECT * FROM monitoring_tasks WHERE id = ?`).get(id) });
  });

  router.post('/tasks/:id/pause', (req: Request, res: Response) => {
    const db = getDb();
    const id = Number(req.params.id);
    db.prepare(`UPDATE monitoring_tasks SET is_active = 0, updated_at = ? WHERE id = ?`).run(
      new Date().toISOString(),
      id
    );
    res.json({ is_active: false, id });
  });

  router.post('/tasks/:id/resume', (req: Request, res: Response) => {
    const db = getDb();
    const id = Number(req.params.id);
    const task = db.prepare(`SELECT interval_minutes FROM monitoring_tasks WHERE id = ?`).get(id) as
      | { interval_minutes: number }
      | undefined;
    if (!task) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    const nextRun = new Date(Date.now() + task.interval_minutes * 60 * 1000).toISOString();
    db.prepare(`UPDATE monitoring_tasks SET is_active = 1, next_run_at = ?, updated_at = ? WHERE id = ?`).run(
      nextRun,
      new Date().toISOString(),
      id
    );
    res.json({ is_active: true, id });
  });

  router.post(
    '/tasks/:id/run',
    asyncHandler(async (req: Request, res: Response) => {
      const db = getDb();
      const id = parsePositiveId(String(req.params.id));
      if (!id) {
        res.status(400).json({ error: 'Invalid schedule ID.' });
        return;
      }
      const task = db.prepare(`SELECT * FROM monitoring_tasks WHERE id = ?`).get(id) as
        | { id: number; source_id: number }
        | undefined;
      if (!task) {
        res.status(404).json({ error: 'Schedule not found.' });
        return;
      }
      try {
        const summary = await executeCollectionRun({
          sourceId: task.source_id,
          taskId: task.id,
          triggerType: 'manual',
        });
        res.json({ run: summary });
      } catch (err) {
        res.status(409).json({ error: err instanceof Error ? err.message : 'Check already running.' });
      }
    })
  );

  router.delete('/tasks/:id', (req: Request, res: Response) => {
    const db = getDb();
    const id = Number(req.params.id);
    db.prepare(`DELETE FROM monitoring_tasks WHERE id = ?`).run(id);
    res.json({ deleted: true, id });
  });

  // Runs
  router.get('/runs', (req: Request, res: Response) => {
    const db = getDb();
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 40));
    const sourceId = req.query.source_id ? Number(req.query.source_id) : null;
    const rows = sourceId
      ? db
          .prepare(
            `SELECT r.*, s.name AS source_name
             FROM collection_runs r LEFT JOIN sources s ON s.id = r.source_id
             WHERE r.source_id = ? ORDER BY r.started_at DESC LIMIT ?`
          )
          .all(sourceId, limit)
      : db
          .prepare(
            `SELECT r.*, s.name AS source_name
             FROM collection_runs r LEFT JOIN sources s ON s.id = r.source_id
             ORDER BY r.started_at DESC LIMIT ?`
          )
          .all(limit);
    res.json({ runs: rows });
  });

  // Items / Data Explorer (paginated, filtered, sorted)
  router.get('/items', (req: Request, res: Response) => {
    const db = getDb();
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(5, Number(req.query.page_size) || 25));
    const offset = (page - 1) * pageSize;

    const clauses: string[] = ['1=1'];
    const params: Array<string | number> = [];

    if (req.query.module) {
      clauses.push('ci.module_slug = ?');
      params.push(String(req.query.module));
    }
    if (req.query.source_id) {
      clauses.push('ci.source_id = ?');
      params.push(Number(req.query.source_id));
    }
    if (req.query.saved === 'true') {
      clauses.push('ci.is_saved = 1');
    }
    if (req.query.unread === 'true') {
      clauses.push('ci.is_read = 0');
    }
    if (req.query.search && String(req.query.search).trim()) {
      const q = `%${String(req.query.search).trim()}%`;
      clauses.push('(ci.title LIKE ? OR ci.summary LIKE ? OR ci.author LIKE ? OR ci.location LIKE ?)');
      params.push(q, q, q, q);
    }

    const allowedSorts: Record<string, string> = {
      last_seen_desc: 'ci.last_seen_at DESC',
      first_seen_desc: 'ci.first_seen_at DESC',
      price_asc: 'COALESCE(ci.price_numeric, 999999999) ASC',
      price_desc: 'COALESCE(ci.price_numeric, -1) DESC',
      title_asc: 'ci.title ASC',
    };
    const sortSql = allowedSorts[String(req.query.sort || 'last_seen_desc')] || 'ci.last_seen_at DESC';

    const whereSql = clauses.join(' AND ');
    const total = (
      db.prepare(`SELECT COUNT(*) AS c FROM collected_items ci WHERE ${whereSql}`).get(...params) as {
        c: number;
      }
    ).c;

    const items = db
      .prepare(
        `SELECT ci.*, s.name AS source_name
         FROM collected_items ci
         LEFT JOIN sources s ON s.id = ci.source_id
         WHERE ${whereSql}
         ORDER BY ${sortSql}
         LIMIT ? OFFSET ?`
      )
      .all(...params, pageSize, offset) as Array<Record<string, any>>;

    res.json({
      items: items.map((item) => ({
        ...item,
        normalized_data: parseJsonSafe(item.normalized_data, {}),
      })),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    });
  });

  router.patch('/items/:id', (req: Request, res: Response) => {
    const db = getDb();
    const id = Number(req.params.id);
    const existing = db.prepare(`SELECT * FROM collected_items WHERE id = ?`).get(id) as
      | Record<string, any>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Item not found.' });
      return;
    }
    const { is_saved, is_read } = req.body || {};
    db.prepare(`UPDATE collected_items SET is_saved = ?, is_read = ? WHERE id = ?`).run(
      is_saved !== undefined ? (is_saved ? 1 : 0) : existing.is_saved,
      is_read !== undefined ? (is_read ? 1 : 0) : existing.is_read,
      id
    );
    res.json({ item: db.prepare(`SELECT * FROM collected_items WHERE id = ?`).get(id) });
  });

  router.get('/items/:id/history', (req: Request, res: Response) => {
    const db = getDb();
    const id = Number(req.params.id);
    const itemRaw = db
      .prepare(
        `SELECT ci.*, s.name AS source_name FROM collected_items ci LEFT JOIN sources s ON s.id = ci.source_id WHERE ci.id = ?`
      )
      .get(id) as Record<string, any> | undefined;
    if (!itemRaw) {
      res.status(404).json({ error: 'Item not found.' });
      return;
    }
    const item = {
      ...itemRaw,
      normalized_data: parseJsonSafe<Record<string, any>>(itemRaw.normalized_data, {}),
    };
    const observations = db
      .prepare(`SELECT * FROM item_observations WHERE item_id = ? ORDER BY observed_at DESC LIMIT 50`)
      .all(id);
    const priceHistory = db
      .prepare(`SELECT * FROM price_history WHERE item_id = ? ORDER BY observed_at ASC LIMIT 200`)
      .all(id);
    const changes = db
      .prepare(`SELECT * FROM change_events WHERE item_id = ? ORDER BY detected_at DESC LIMIT 50`)
      .all(id);

    res.json({ item, observations, priceHistory, changes });
  });

  // Price Tracker overview items + histories
  router.get('/price-tracker', (_req: Request, res: Response) => {
    const db = getDb();
    const productsRaw = db
      .prepare(
        `SELECT ci.*, s.name AS source_name,
                (SELECT ph.previous_price FROM price_history ph WHERE ph.item_id = ci.id ORDER BY ph.observed_at DESC LIMIT 1) AS previous_price,
                (SELECT ph.pct_change FROM price_history ph WHERE ph.item_id = ci.id ORDER BY ph.observed_at DESC LIMIT 1) AS pct_change
         FROM collected_items ci
         JOIN sources s ON s.id = ci.source_id
         WHERE ci.module_slug IN (
           'price_tracker',
           'deals_coupons',
           'stock_availability',
           'real_estate',
           'crypto_stocks',
           'travel_flights',
           'competitor_monitor'
         ) OR ci.price_numeric IS NOT NULL
         ORDER BY ci.last_seen_at DESC`
      )
      .all() as Array<Record<string, any>>;

    const products = productsRaw.map((p) => ({
      ...p,
      normalized_data: parseJsonSafe<Record<string, any>>(p.normalized_data, {}),
    }));

    const series = db
      .prepare(
        `SELECT ph.*, ci.title AS item_title
         FROM price_history ph
         JOIN collected_items ci ON ci.id = ph.item_id
         ORDER BY ph.observed_at ASC
         LIMIT 500`
      )
      .all();

    res.json({ products, priceHistory: series });
  });

  // Changes feed
  router.get('/changes', (req: Request, res: Response) => {
    const db = getDb();
    const moduleSlug = req.query.module ? String(req.query.module) : '';
    const clauses = ['1=1'];
    const params: string[] = [];
    if (moduleSlug) {
      clauses.push('c.module_slug = ?');
      params.push(moduleSlug);
    }

    const rows = db
      .prepare(
        `SELECT c.*, s.name AS source_name, ci.title AS item_title, ci.canonical_url AS item_url
         FROM change_events c
         LEFT JOIN sources s ON s.id = c.source_id
         LEFT JOIN collected_items ci ON ci.id = c.item_id
         WHERE ${clauses.join(' AND ')}
         ORDER BY c.detected_at DESC
         LIMIT 100`
      )
      .all(...params) as Array<Record<string, any>>;

    res.json({
      changes: rows.map((r) => ({
        ...r,
        diff_details: parseJsonSafe(r.diff_details, {}),
      })),
    });
  });

  // Notifications
  router.get('/notifications', (_req: Request, res: Response) => {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT n.*, s.name AS source_name
         FROM notifications n
         LEFT JOIN sources s ON s.id = n.source_id
         ORDER BY n.created_at DESC
         LIMIT 100`
      )
      .all() as Array<Record<string, any>>;

    const deliveries = db
      .prepare(`SELECT * FROM notification_deliveries ORDER BY attempted_at DESC LIMIT 300`)
      .all() as Array<Record<string, any>>;

    const deliveryByNotif = new Map<number, any[]>();
    for (const d of deliveries) {
      const list = deliveryByNotif.get(d.notification_id) || [];
      list.push(d);
      deliveryByNotif.set(d.notification_id, list);
    }

    res.json({
      notifications: rows.map((n) => ({
        ...n,
        deliveries: deliveryByNotif.get(n.id) || [],
      })),
    });
  });

  router.post('/notifications/:id/read', (req: Request, res: Response) => {
    const db = getDb();
    db.prepare(`UPDATE notifications SET is_read = 1 WHERE id = ?`).run(Number(req.params.id));
    res.json({ ok: true });
  });

  router.post('/notifications/read-all', (_req: Request, res: Response) => {
    const db = getDb();
    db.prepare(`UPDATE notifications SET is_read = 1 WHERE is_read = 0`).run();
    res.json({ ok: true });
  });

  // Integrations & Settings
  router.get('/integrations', (_req: Request, res: Response) => {
    res.json({
      integrations: getIntegrationStatuses(),
      preferences: getNotificationPreferences(),
    });
  });

  router.post(
    '/integrations/test/:provider',
    asyncHandler(async (req: Request, res: Response) => {
      const provider = String(req.params.provider) as NotificationProvider;
      const allowed: NotificationProvider[] = ['in_app', 'telegram', 'discord', 'ntfy', 'slack', 'email'];
      if (!allowed.includes(provider)) {
        res.status(400).json({ error: `Unknown notification channel "${provider}".` });
        return;
      }
      const result = await testNotificationProvider(provider);
      res.json({ provider, ...result });
    })
  );

  router.get('/settings', (_req: Request, res: Response) => {
    const db = getDb();
    const securityLogs = db
      .prepare(`SELECT * FROM security_logs ORDER BY created_at DESC LIMIT 30`)
      .all();
    res.json({
      authMode: config.authMode,
      userAgent: config.userAgent,
      minIntervalMinutes: config.minIntervalMinutes,
      maxConcurrentFetches: config.maxConcurrentFetches,
      dataDir: config.dataDir,
      dbPath: config.dbPath,
      notificationPreferences: getNotificationPreferences(),
      securityLogs,
    });
  });

  router.put('/settings/notifications', (req: Request, res: Response) => {
    const db = getDb();
    const { enabled_channels, ntfy_topic_url, dedup_window_minutes } = req.body || {};
    if (ntfy_topic_url) {
      const check = validateUrlSyntax(String(ntfy_topic_url));
      if (!check.valid) {
        res.status(400).json({ error: `Invalid ntfy URL: ${check.reason}` });
        return;
      }
    }
    const payload = {
      enabled_channels: enabled_channels || getNotificationPreferences().enabled_channels,
      ntfy_topic_url: String(ntfy_topic_url || '').trim(),
      dedup_window_minutes: Math.max(1, Number(dedup_window_minutes) || 30),
    };
    db.prepare(
      `INSERT OR REPLACE INTO app_settings (key, value_json, updated_at) VALUES ('notification_preferences', ?, ?)`
    ).run(JSON.stringify(payload), new Date().toISOString());

    res.json({ preferences: getNotificationPreferences() });
  });

  // Reports & Digests (Deterministic non-AI summary + optional AI check)
  router.get('/reports/summary', (req: Request, res: Response) => {
    const db = getDb();
    const days = Math.min(90, Math.max(1, Number(req.query.days) || 7));
    const moduleSlug = req.query.module ? String(req.query.module) : '';
    const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

    const modClause = moduleSlug ? 'AND module_slug = ?' : '';
    const args = moduleSlug ? [cutoff, moduleSlug] : [cutoff];

    const runs = db
      .prepare(
        `SELECT status, COUNT(*) AS count, COALESCE(SUM(items_discovered), 0) AS discovered, COALESCE(SUM(items_updated), 0) AS updated
         FROM collection_runs WHERE started_at >= ? ${modClause} GROUP BY status`
      )
      .all(...args) as Array<Record<string, any>>;

    const changesByType = db
      .prepare(
        `SELECT change_type, COUNT(*) AS count FROM change_events WHERE detected_at >= ? ${modClause} GROUP BY change_type`
      )
      .all(...args) as Array<Record<string, any>>;

    const newDiscoveries = db
      .prepare(
        `SELECT title, module_slug, canonical_url, price_numeric, currency, first_seen_at
         FROM collected_items WHERE first_seen_at >= ? ${modClause} ORDER BY first_seen_at DESC LIMIT 25`
      )
      .all(...args);

    const failedRuns = db
      .prepare(
        `SELECT r.*, s.name AS source_name
         FROM collection_runs r LEFT JOIN sources s ON s.id = r.source_id
         WHERE r.started_at >= ? AND r.status = 'failed' ${moduleSlug ? 'AND r.module_slug = ?' : ''}
         ORDER BY r.started_at DESC LIMIT 15`
      )
      .all(...args);

    const totalDiscovered = runs.reduce((acc, r) => acc + Number(r.discovered || 0), 0);
    const totalUpdated = runs.reduce((acc, r) => acc + Number(r.updated || 0), 0);
    const totalFailed = runs
      .filter((r) => r.status === 'failed')
      .reduce((acc, r) => acc + Number(r.count || 0), 0);

    res.json({
      periodDays: days,
      moduleSlug: moduleSlug || 'all',
      generatedAt: new Date().toISOString(),
      aiSummaryConfigured: resolveAiRuntime().configured,
      aiRuntime: resolveAiRuntime(),
      deterministicSummary: `Over the past ${days} day(s), OMNIRADAR discovered ${totalDiscovered} new item(s), recorded ${totalUpdated} update(s), and logged ${totalFailed} failed run(s).`,
      runsBreakdown: runs,
      changesByType,
      newDiscoveries,
      failedRuns,
    });
  });

  // Universal Server-Side AI Intelligence Endpoints (Gemini / OpenAI-compatible / Anthropic / Ollama)
  router.get('/ai/status', (_req: Request, res: Response) => {
    res.json(resolveAiRuntime());
  });

  router.post(
    '/ai/suggest-rules',
    asyncHandler(async (req: Request, res: Response) => {
      if (!checkRateLimit(`ai:${req.ip}`, 20, 60_000)) {
        res.status(429).json({ error: 'Rate limit exceeded for AI suggestions.' });
        return;
      }
      const {
        url = '',
        module_slug = 'custom_monitor',
        pageTitle = '',
        headings = [],
        suggestedItemSelectors = [],
        detectedPriceCandidates = [],
      } = req.body || {};

      const outcome = await suggestExtractionRulesWithAi({
        url: String(url),
        moduleSlug: String(module_slug),
        pageTitle: String(pageTitle),
        headings: Array.isArray(headings) ? headings : [],
        suggestedItemSelectors: Array.isArray(suggestedItemSelectors) ? suggestedItemSelectors : [],
        detectedPriceCandidates: Array.isArray(detectedPriceCandidates) ? detectedPriceCandidates : [],
      });

      if (!outcome.ok) {
        res.status(outcome.provider === 'none' ? 503 : 502).json(outcome);
        return;
      }
      res.json(outcome);
    })
  );

  router.post(
    '/ai/analyze',
    asyncHandler(async (req: Request, res: Response) => {
      if (!checkRateLimit(`ai:${req.ip}`, 20, 60_000)) {
        res.status(429).json({ error: 'Rate limit exceeded for AI analysis.' });
        return;
      }
      const db = getDb();
      const { module_slug = '', question = '' } = req.body || {};
      const clauses = ['1=1'];
      const params: string[] = [];
      if (module_slug) {
        clauses.push('ci.module_slug = ?');
        params.push(String(module_slug));
      }

      const items = db
        .prepare(
          `SELECT ci.title, ci.summary, ci.price_numeric, ci.currency, ci.availability, ci.author, ci.location, ci.last_seen_at, s.name AS source_name
           FROM collected_items ci
           LEFT JOIN sources s ON s.id = ci.source_id
           WHERE ${clauses.join(' AND ')}
           ORDER BY ci.last_seen_at DESC
           LIMIT 25`
        )
        .all(...params);

      if (items.length === 0) {
        res.status(400).json({ error: 'No items saved in this category yet to summarize.' });
        return;
      }

      const prompt = `Analyze these ${items.length} real collected records from OMNIRADAR (module: ${module_slug || 'all'}).\nUser focus: ${String(question || 'Highlight top patterns, notable deals/opportunities, anomalies, and actionable takeaways.')}\n\nRecords JSON:\n${JSON.stringify(items, null, 2)}`;

      const result = await generateAiText(
        'You are OMNIRADAR Intelligence Analyst. Only reference facts present in the supplied records. Be concise, structured, and actionable.',
        prompt
      );
      if (!result.ok) {
        res.status(result.provider === 'none' ? 503 : 502).json(result);
        return;
      }
      res.json(result);
    })
  );

  router.post(
    '/reports/ai-digest',
    asyncHandler(async (req: Request, res: Response) => {
      if (!checkRateLimit(`ai:${req.ip}`, 15, 60_000)) {
        res.status(429).json({ error: 'Rate limit exceeded for AI summary.' });
        return;
      }
      const db = getDb();
      const days = Math.min(90, Math.max(1, Number(req.body?.days) || 7));
      const moduleSlug = req.body?.moduleSlug ? String(req.body.moduleSlug) : '';
      const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
      const modClause = moduleSlug ? 'AND module_slug = ?' : '';
      const args = moduleSlug ? [cutoff, moduleSlug] : [cutoff];

      const discoveries = db
        .prepare(
          `SELECT title, module_slug, price_numeric, currency, summary, first_seen_at
           FROM collected_items WHERE first_seen_at >= ? ${modClause} ORDER BY first_seen_at DESC LIMIT 20`
        )
        .all(...args);
      const changes = db
        .prepare(
          `SELECT change_type, summary, detected_at FROM change_events WHERE detected_at >= ? ${modClause} ORDER BY detected_at DESC LIMIT 20`
        )
        .all(...args);

      const result = await generateAiText(
        'You are OMNIRADAR Executive Intelligence Synthesizer. Produce a crisp executive brief covering key discoveries, price/content shifts, and suggested next actions grounded strictly in the provided database records.',
        `Time window: last ${days} days (module: ${moduleSlug || 'all'}).\nDiscoveries: ${JSON.stringify(discoveries)}\nChanges: ${JSON.stringify(changes)}`
      );
      if (!result.ok) {
        res.status(result.provider === 'none' ? 503 : 502).json(result);
        return;
      }
      res.json(result);
    })
  );

  // Real Analytics Series
  router.get('/analytics', (_req: Request, res: Response) => {
    const db = getDb();
    const dailyRuns = db
      .prepare(
        `SELECT substr(started_at, 1, 10) AS day,
                SUM(CASE WHEN status IN ('completed', 'partially_completed') THEN 1 ELSE 0 END) AS success,
                SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed,
                COALESCE(SUM(items_discovered), 0) AS discovered
         FROM collection_runs
         GROUP BY substr(started_at, 1, 10)
         ORDER BY day ASC
         LIMIT 30`
      )
      .all();

    const moduleDistribution = db
      .prepare(
        `SELECT m.name AS module_name, m.slug AS module_slug,
                (SELECT COUNT(*) FROM collected_items ci WHERE ci.module_slug = m.slug) AS items_count,
                (SELECT COUNT(*) FROM sources s WHERE s.module_slug = m.slug) AS sources_count
         FROM modules m
         ORDER BY items_count DESC`
      )
      .all();

    res.json({ dailyRuns, moduleDistribution });
  });

  // Exports & Datasets
  router.get('/exports/history', (_req: Request, res: Response) => {
    const db = getDb();
    const exportsList = db
      .prepare(`SELECT * FROM dataset_exports ORDER BY created_at DESC LIMIT 50`)
      .all();
    res.json({ exports: exportsList });
  });

  router.post('/exports/generate', (req: Request, res: Response) => {
    const { format = 'readable_html', name = 'omniradar-saved-items', filters = {} } = req.body || {};
    if (!['readable_html', 'txt', 'csv', 'json', 'excel_xml'].includes(format)) {
      res.status(400).json({ error: 'Format must be readable_html, txt, csv, json, or excel_xml.' });
      return;
    }

    const result = buildDatasetExport(format, name, filters);
    res.setHeader('Content-Type', result.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    res.setHeader('X-Total-Rows', String(result.totalRows));
    res.setHeader('X-Skipped-Rows', String(result.skippedRows));
    res.send(result.content);
  });

  // Backups & Restore
  router.get('/backups/download', (_req: Request, res: Response) => {
    try {
      const { filename, buffer } = createDatabaseBackupBuffer();
      res.setHeader('Content-Type', 'application/x-sqlite3');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(buffer);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Backup failed.' });
    }
  });

  router.post(
    '/backups/restore',
    express.raw({ type: 'application/octet-stream', limit: '50mb' }),
    (req: Request, res: Response) => {
      if (!Buffer.isBuffer(req.body)) {
        res.status(400).json({ error: 'Send the SQLite .db file as binary application/octet-stream.' });
        return;
      }
      const outcome = validateAndRestoreDatabase(req.body);
      if (!outcome.restored) {
        res.status(400).json({ error: outcome.message });
        return;
      }
      res.json(outcome);
    }
  );

  router.use((_req: Request, res: Response) => {
    res.status(404).json({ error: 'Requested API endpoint not found.' });
  });

  return router;
}
