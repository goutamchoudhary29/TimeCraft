#!/usr/bin/env node
/**
 * One-time TimeCraft Watch Image Migration Script -> Cloudinary (timecraft/watches)
 *
 * Usage:
 *   # Preview discovered images without uploading:
 *   node scripts/migrate-images-to-cloudinary.mjs --dry-run
 *
 *   # Upload all watch images to Cloudinary, update seed SQL files, and generate MySQL UPDATE SQL:
 *   $env:CLOUDINARY_CLOUD_NAME="your_cloud_name"
 *   $env:CLOUDINARY_API_KEY="your_api_key"
 *   $env:CLOUDINARY_API_SECRET="your_api_secret"
 *   node scripts/migrate-images-to-cloudinary.mjs
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DRY_RUN = process.argv.includes('--dry-run');

const CLOUD_NAME = (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
const API_KEY = (process.env.CLOUDINARY_API_KEY || '').trim();
const API_SECRET = (process.env.CLOUDINARY_API_SECRET || '').trim();
const TARGET_FOLDER = (process.env.CLOUDINARY_WATCHES_FOLDER || 'timecraft/watches').trim();

const SQL_SEED_FILES = [
    path.join(ROOT, 'backend', 'src', 'main', 'resources', 'db', 'sample', 'V100__sample_catalog.sql'),
    path.join(ROOT, 'backend', 'src', 'main', 'resources', 'db', 'sample', 'V102__indian_brands_titan_fastrack.sql'),
    path.join(ROOT, 'backend', 'src', 'main', 'resources', 'db', 'sample', 'V103__womens_watches_collection.sql')
].filter(f => fs.existsSync(f));

const LOCAL_IMAGES_DIR = path.join(ROOT, 'frontend', 'images');
const OUTPUT_MAP_PATH = path.join(ROOT, 'scripts', 'cloudinary-url-map.json');
const OUTPUT_MYSQL_PATH = path.join(ROOT, 'scripts', 'update-mysql-cloudinary-urls.sql');

function withAutoOptimization(secureUrl) {
    if (!secureUrl || !secureUrl.includes('res.cloudinary.com') || !secureUrl.includes('/image/upload/')) {
        return secureUrl;
    }
    if (secureUrl.includes('/image/upload/f_auto,q_auto/')) {
        return secureUrl;
    }
    return secureUrl.replace('/image/upload/', '/image/upload/f_auto,q_auto/');
}

function signParams(params, secret) {
    const sorted = Object.keys(params)
        .sort()
        .map(k => `${k}=${params[k]}`)
        .join('&');
    return crypto.createHash('sha1').update(sorted + secret, 'utf8').digest('hex');
}

async function uploadToCloudinary(fileOrUrl, publicIdHint) {
    const timestamp = Math.floor(Date.now() / 1000);
    const signedParams = {
        folder: TARGET_FOLDER,
        overwrite: 'true',
        public_id: publicIdHint,
        timestamp: String(timestamp)
    };
    const signature = signParams(signedParams, API_SECRET);

    const form = new URLSearchParams();
    form.set('file', fileOrUrl);
    form.set('api_key', API_KEY);
    form.set('timestamp', String(timestamp));
    form.set('folder', TARGET_FOLDER);
    form.set('overwrite', 'true');
    form.set('public_id', publicIdHint);
    form.set('signature', signature);

    const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(CLOUD_NAME)}/image/upload`;
    const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString()
    });
    const data = await res.json();
    if (!res.ok || data.error) {
        throw new Error(data?.error?.message || `HTTP ${res.status}`);
    }
    return {
        secureUrl: withAutoOptimization(data.secure_url),
        publicId: data.public_id
    };
}

function walkLocalRasterImages(dir) {
    if (!fs.existsSync(dir)) return [];
    const results = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            results.push(...walkLocalRasterImages(full));
        } else if (/\.(jpe?g|png|webp)$/i.test(entry.name)) {
            results.push(full);
        }
    }
    return results;
}

function extractSeedImageUrls() {
    const urlSet = new Set();
    const regex = /'(https:\/\/images\.unsplash\.com\/[^']+|\/(?:images|assets)\/[^']+\.(?:jpe?g|png|webp))'/gi;
    for (const file of SQL_SEED_FILES) {
        const content = fs.readFileSync(file, 'utf8');
        let m;
        while ((m = regex.exec(content)) !== null) {
            urlSet.add(m[1]);
        }
    }
    return [...urlSet];
}

function makePublicId(source, index) {
    const hash = crypto.createHash('sha1').update(source).digest('hex').slice(0, 10);
    return `watch-${String(index + 1).padStart(2, '0')}-${hash}`;
}

function sqlEscape(val) {
    return String(val).replace(/'/g, "''");
}

async function main() {
    const seedUrls = extractSeedImageUrls();
    const localImages = walkLocalRasterImages(LOCAL_IMAGES_DIR);

    console.log(`Discovered ${seedUrls.length} unique seed image URL(s) across ${SQL_SEED_FILES.length} SQL files.`);
    console.log(`Discovered ${localImages.length} local raster image(s) in frontend/images.`);

    if (DRY_RUN) {
        console.log('\n[DRY RUN] Sample seed URLs to migrate to folder:', TARGET_FOLDER);
        seedUrls.forEach((u, i) => console.log(`  ${i + 1}. ${u}`));
        localImages.forEach((f, i) => console.log(`  Local ${i + 1}. ${path.relative(ROOT, f)}`));
        return;
    }

    if (!CLOUD_NAME || !API_KEY || !API_SECRET) {
        console.error('ERROR: Missing Cloudinary environment variables.');
        console.error('Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET, then re-run.');
        process.exit(1);
    }

    const urlMap = {};

    for (let i = 0; i < seedUrls.length; i++) {
        const srcUrl = seedUrls[i];
        const pubId = makePublicId(srcUrl, i);
        console.log(`[${i + 1}/${seedUrls.length}] Uploading ${srcUrl} -> ${TARGET_FOLDER}/${pubId} ...`);
        const uploaded = await uploadToCloudinary(srcUrl, pubId);
        urlMap[srcUrl] = uploaded.secureUrl;
        console.log(`   -> ${uploaded.secureUrl}`);
    }

    for (let i = 0; i < localImages.length; i++) {
        const absFile = localImages[i];
        const relWebPath = '/' + path.relative(path.join(ROOT, 'frontend'), absFile).replace(/\\/g, '/');
        const ext = path.extname(absFile).toLowerCase().replace('.', '');
        const mime = ext === 'png' ? 'image/png' : (ext === 'webp' ? 'image/webp' : 'image/jpeg');
        const dataUri = `data:${mime};base64,${fs.readFileSync(absFile).toString('base64')}`;
        const pubId = path.basename(absFile, path.extname(absFile)).replace(/[^a-zA-Z0-9_-]/g, '-');
        console.log(`[Local ${i + 1}/${localImages.length}] Uploading ${relWebPath} -> ${TARGET_FOLDER}/${pubId} ...`);
        const uploaded = await uploadToCloudinary(dataUri, pubId);
        urlMap[relWebPath] = uploaded.secureUrl;
        console.log(`   -> ${uploaded.secureUrl}`);
    }

    fs.writeFileSync(OUTPUT_MAP_PATH, JSON.stringify(urlMap, null, 2) + '\n', 'utf8');
    console.log(`\nSaved URL map -> ${path.relative(ROOT, OUTPUT_MAP_PATH)}`);

    for (const file of SQL_SEED_FILES) {
        let sql = fs.readFileSync(file, 'utf8');
        let replacements = 0;
        for (const [oldUrl, newUrl] of Object.entries(urlMap)) {
            if (sql.includes(oldUrl)) {
                sql = sql.split(oldUrl).join(newUrl);
                replacements++;
            }
        }
        if (replacements > 0) {
            fs.writeFileSync(file, sql, 'utf8');
            console.log(`Updated ${replacements} URL(s) in ${path.relative(ROOT, file)}`);
        }
    }

    const sqlStatements = [
        '-- Auto-generated Cloudinary URL migration for TimeCraft MySQL (defaultdb)',
        '-- Run this against your MySQL database after uploading assets to Cloudinary.',
        'START TRANSACTION;'
    ];
    for (const [oldUrl, newUrl] of Object.entries(urlMap)) {
        const o = sqlEscape(oldUrl);
        const n = sqlEscape(newUrl);
        sqlStatements.push(`UPDATE product_images SET url = '${n}' WHERE url = '${o}';`);
        sqlStatements.push(`UPDATE brands SET banner_url = '${n}' WHERE banner_url = '${o}';`);
        sqlStatements.push(`UPDATE categories SET image_url = '${n}' WHERE image_url = '${o}';`);
    }
    sqlStatements.push('COMMIT;');
    fs.writeFileSync(OUTPUT_MYSQL_PATH, sqlStatements.join('\n') + '\n', 'utf8');
    console.log(`Generated MySQL update script -> ${path.relative(ROOT, OUTPUT_MYSQL_PATH)}`);
}

main().catch((err) => {
    console.error('Migration failed:', err.message);
    process.exit(1);
});
