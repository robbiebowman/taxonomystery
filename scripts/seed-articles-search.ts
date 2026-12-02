#!/usr/bin/env tsx

import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import { resolveWikipediaArticle } from '../lib/wikiSearch';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const envSearchOrder = ['.env.local', '.env'];
let envLoaded = false;
for (const candidate of envSearchOrder) {
  const candidatePath = path.resolve(process.cwd(), candidate);
  if (existsSync(candidatePath)) {
    loadEnv({ path: candidatePath, override: true });
    envLoaded = true;
    break;
  }
}

if (!envLoaded) {
  loadEnv();
}

async function seedArticlesFromSearch() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseKey) {
    console.error('❌ Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables');
    console.error('Make sure you have a .env.local or .env file with your Supabase credentials');
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, supabaseKey);

  console.log('🌱 Starting GPT article seeding using Wikipedia search...');

  const articlesFile = path.join(__dirname, '../articles/gpt-generated.txt');
  const fileContent = await fs.readFile(articlesFile, 'utf8').catch((error) => {
    console.error('❌ Failed to read articles/gpt-generated.txt:', error.message);
    process.exit(1);
  });

  const requestedTitles = fileContent
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));

  if (requestedTitles.length === 0) {
    console.log('ℹ️ No articles found in articles/gpt-generated.txt');
    return;
  }

  console.log(`📖 Found ${requestedTitles.length} requested articles`);

  // Page through existing titles: PostgREST caps each response at 1000 rows.
  const existingTitles = new Set<string>();
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from('articles')
      .select('title')
      .order('id')
      .range(from, from + pageSize - 1);

    if (error) {
      console.error('❌ Failed to fetch existing articles:', error.message);
      process.exit(1);
    }

    for (const row of data ?? []) existingTitles.add(row.title);
    if (!data || data.length < pageSize) break;
  }
  console.log(`🗄️ ${existingTitles.size} articles already in the database`);

  const titlesToResolve = [...new Set(requestedTitles)].filter((title) => !existingTitles.has(title));
  console.log(`🔎 Resolving ${titlesToResolve.length} titles not already present`);

  const resolved: Array<NonNullable<Awaited<ReturnType<typeof resolveWikipediaArticle>>>> = [];

  for (const title of titlesToResolve) {
    try {
      const result = await resolveWikipediaArticle(title);

      if (!result) {
        console.warn(`⚠️ Could not resolve "${title}" via Wikipedia search`);
        continue;
      }

      if (result.status !== 200) {
        console.warn(`⚠️ Wikipedia summary check for "${result.resolvedTitle}" returned status ${result.status}`);
        continue;
      }

      resolved.push(result);
      if (result.originalTitle !== result.resolvedTitle) {
        console.log(`🔍 Matched "${result.originalTitle}" → "${result.resolvedTitle}"`);
      } else {
        console.log(`✅ Verified "${result.resolvedTitle}"`);
      }
    } catch (error) {
      console.error(`❌ Failed to resolve "${title}":`, (error as Error).message);
    }
  }

  if (resolved.length === 0) {
    console.log('⚠️ No articles resolved successfully');
    return;
  }

  const uniqueByTitle = new Map<string, typeof resolved[number]>();
  for (const article of resolved) {
    if (!uniqueByTitle.has(article.resolvedTitle)) {
      uniqueByTitle.set(article.resolvedTitle, article);
    }
  }

  const uniqueArticles = Array.from(uniqueByTitle.values());

  const newRecords = uniqueArticles
    .filter((article) => !existingTitles.has(article.resolvedTitle))
    .map((article) => ({
      title: article.resolvedTitle,
      wikipedia_url: article.wikipediaUrl,
    }));

  if (newRecords.length === 0) {
    console.log('✅ All resolved articles already exist in the database');
    return;
  }

  console.log(`➕ Inserting ${newRecords.length} new articles (${uniqueArticles.length - newRecords.length} already exist)`);

  const batchSize = 100;
  let inserted = 0;
  for (let i = 0; i < newRecords.length; i += batchSize) {
    const batch = newRecords.slice(i, i + batchSize);
    const { data, error } = await supabase
      .from('articles')
      .upsert(batch, { onConflict: 'title', ignoreDuplicates: true })
      .select('id');

    if (error) {
      console.error(`❌ Error inserting batch ${Math.floor(i / batchSize) + 1}:`, error.message);
      process.exit(1);
    }

    inserted += data?.length ?? 0;
    console.log(`📝 Inserted batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(newRecords.length / batchSize)} (${inserted}/${newRecords.length} articles)`);
  }

  console.log(`✅ Successfully seeded ${inserted} articles!`);
}

seedArticlesFromSearch();
