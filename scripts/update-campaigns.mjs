// Fetches live public clipping campaigns from Content Rewards into campaigns.json.
// Zero extra dependencies — runs cleanly in GitHub Actions (Node 20+) or Bun.

import {readFile, writeFile} from 'node:fs/promises'
import path from 'node:path'

const DISCOVER_URL = 'https://contentrewards.com/c/discover'
const OUTPUT_PATH = path.resolve(process.cwd(), 'campaigns.json')

const FALLBACK_DEALS = [
	{
		id: 'contentrewards-discover',
		title: 'Browse Active Clipping Campaigns on Content Rewards',
		creator: 'Content Rewards',
		platform: 'YouTube, TikTok, Instagram',
		status: 'Open',
		url: 'https://contentrewards.com/r/creator-0a366268'
	},
	{
		id: 'clipster-discover',
		title: 'Browse Active UGC & Music Clipping Briefs (India IMPS)',
		creator: 'Clipster',
		platform: 'YouTube, TikTok, Instagram',
		status: 'Open',
		url: 'https://clipster.com/r/ganesh875'
	},
	{
		id: 'vyro-discover',
		title: 'Browse Verified-View Clipping Campaigns on Vyro',
		creator: 'Vyro',
		platform: 'YouTube, TikTok, Instagram',
		status: 'Open',
		url: 'https://app.vyro.com/login?ref=sdqn9uf6'
	}
]

function stripTags(html) {
	return html
		.replace(/<script[\s\S]*?<\/script>/gi, ' ')
		.replace(/<style[\s\S]*?<\/style>/gi, ' ')
		.replace(/<[^>]+>/g, ' ')
		.replace(/&amp;/g, '&')
		.replace(/&quot;/g, '"')
		.replace(/&#39;|&apos;/g, "'")
		.replace(/&nbsp;/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()
}

function parseDiscoverCards(html) {
	const deals = []
	const seen = new Set()
	const anchorRe = /<a\b([^>]*)href=["']([^"'#]+)["']([^>]*)>([\s\S]*?)<\/a>/gi
	let match = anchorRe.exec(html)
	while (match !== null) {
		const attrs = `${match[1] ?? ''} ${match[3] ?? ''}`
		const href = (match[2] ?? '').split('?')[0].trim()
		const rawInner = match[4] ?? ''
		if (/^\/c\/campaigns\/[0-9a-f-]{36}$/i.test(href) && !seen.has(href)) {
			const ariaMatch = /aria-label=["']Preview\s+([^"']+)["']/i.exec(attrs)
			const innerText = stripTags(rawInner)
			const title = (ariaMatch?.[1] ?? innerText).replace(/\s+/g, ' ').trim().slice(0, 140)
			if (title.length >= 4) {
				seen.add(href)
				const poolMatch = /\$\s?[\d,]+(?:\.\d+)?[KM]?\s*pool/i.exec(innerText)
				const rateMatch = /\$\s?[\d,]+(?:\.\d+)?\s*(?:\/\s*1k|per\s*1k)/i.exec(innerText)
				const imgMatch = /<img[^>]*src=["'](https:\/\/crusercontent\.com\/[^"']+)["']/i.exec(rawInner)
				const rewardText = (rateMatch?.[0] ?? poolMatch?.[0])?.trim()
				const kind = poolMatch ? 'pool' : rateMatch ? 'rate' : undefined
				deals.push({
					id: `cr-${href.slice(-12)}`,
					title,
					creator: 'Content Rewards',
					...(rewardText ? {rewardText} : {}),
					...(kind ? {kind} : {}),
					...(imgMatch?.[1] ? {posterUrl: imgMatch[1]} : {}),
					status: 'Accepting clips',
					url: `https://contentrewards.com${href}`
				})
			}
		}
		match = anchorRe.exec(html)
	}
	return deals.slice(0, 12)
}

async function main() {
	let liveDeals = []
	try {
		const res = await fetch(DISCOVER_URL, {
			headers: {Accept: 'text/html', 'User-Agent': 'AI-ClipStudio-FeedBot/1.0'},
			signal: AbortSignal.timeout(15_000)
		})
		if (!res.ok) throw new Error(`HTTP ${res.status}`)
		const html = await res.text()
		liveDeals = parseDiscoverCards(html)
		console.log(`[update-campaigns] Found ${liveDeals.length} live deals on Content Rewards.`)
	} catch (err) {
		console.warn(`[update-campaigns] Fetch skipped: ${err instanceof Error ? err.message : String(err)}`)
	}

	if (liveDeals.length === 0) {
		try {
			await readFile(OUTPUT_PATH, 'utf8')
			console.log('[update-campaigns] Keeping existing campaigns.json unchanged.')
			return
		} catch {
			// Fall through and write fallback starter feed if file is missing.
		}
	}

	const merged = liveDeals.length > 0 ? [...liveDeals, ...FALLBACK_DEALS] : FALLBACK_DEALS
	const next = {
		updatedAt: new Date().toISOString(),
		deals: merged
	}
	await writeFile(OUTPUT_PATH, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
	console.log(`[update-campaigns] Wrote ${merged.length} deals to campaigns.json.`)
}

await main()
