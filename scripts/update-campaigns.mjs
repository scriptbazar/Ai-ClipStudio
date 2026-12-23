// Fetches live public clipping campaigns from Content Rewards into campaigns.json.
// Zero extra dependencies — runs cleanly in GitHub Actions (Node 20+) or Bun.

import {randomUUID} from 'node:crypto'
import {readFile, rename, rm, writeFile} from 'node:fs/promises'
import path from 'node:path'
import {pathToFileURL} from 'node:url'

const DISCOVER_URL = 'https://contentrewards.com/c/discover'
const OUTPUT_PATH = path.resolve(process.cwd(), 'campaigns.json')

export const DEFAULT_MIN_SCRAPED_DEALS = 3
export const DEFAULT_MAX_NEW_DEALS = 6
export const DEFAULT_MAX_TOTAL_DEALS = 24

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

export function normalizeTitleKey(title) {
	return String(title ?? '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, ' ')
		.trim()
}

const CTA_TITLE_RE = /^(?:view|join|open|browse|apply|see|explore|start)(?:\s+(?:the|this))?\s+(?:campaign|deal|brief|offer|now|more)?$/i

export function isBogusDeal(deal) {
	if (!deal || typeof deal !== 'object') return true
	const title = typeof deal.title === 'string' ? deal.title.trim() : ''
	const url = typeof deal.url === 'string' ? deal.url.trim() : ''
	if (title.length < 4 || !/^https:\/\//i.test(url)) return true
	if (CTA_TITLE_RE.test(title)) return true
	if (title.toLowerCase() === 'whop' && url.toLowerCase().includes('whop.com')) return true
	try {
		const parsed = new URL(url)
		if (parsed.hostname.toLowerCase().endsWith('whop.com') && (title.toLowerCase() === 'whop' || parsed.pathname === '/' || parsed.pathname === '')) {
			return true
		}
	} catch {
		return true
	}
	return false
}

export function isReferralUrl(rawUrl) {
	if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false
	try {
		const parsed = new URL(rawUrl.trim())
		if (/^\/r\/[^/]+/i.test(parsed.pathname)) return true
		if (parsed.searchParams.has('ref') || parsed.searchParams.has('referral')) return true
		return /creator-0a366268|ganesh875|sdqn9uf6/i.test(rawUrl)
	} catch {
		return false
	}
}

export function isContentRewardsDeal(deal) {
	if (!deal || typeof deal !== 'object') return false
	if (typeof deal.id === 'string' && /^cr-/i.test(deal.id)) return true
	if (typeof deal.creator === 'string' && /content\s*rewards/i.test(deal.creator)) return true
	if (typeof deal.url === 'string') {
		try {
			const host = new URL(deal.url).hostname.toLowerCase()
			if (host === 'contentrewards.com' || host.endsWith('.contentrewards.com')) return true
		} catch {
			// ignore malformed URL
		}
	}
	return false
}

function pickPreferredUrl(existingUrl, scrapedUrl) {
	const existing = typeof existingUrl === 'string' ? existingUrl.trim() : ''
	const scraped = typeof scrapedUrl === 'string' ? scrapedUrl.trim() : ''
	if (existing && isReferralUrl(existing)) return existing
	const scrapedValid = /^https:\/\//i.test(scraped) && !/whop\.com/i.test(scraped)
	if (!existing) return scrapedValid ? scraped : ''
	if (!scrapedValid) return existing
	return existing
}

function mergeDeal(existing, scraped) {
	const existingCreator = typeof existing.creator === 'string' ? existing.creator.trim() : ''
	const scrapedCreator = typeof scraped.creator === 'string' ? scraped.creator.trim() : ''
	const existingPoster = typeof existing.posterUrl === 'string' ? existing.posterUrl.trim() : ''
	const scrapedPoster = typeof scraped.posterUrl === 'string' ? scraped.posterUrl.trim() : ''
	const rewardText = typeof scraped.rewardText === 'string' && scraped.rewardText.trim() ? scraped.rewardText.trim() : existing.rewardText
	const kind = scraped.kind === 'pool' || scraped.kind === 'rate' || scraped.kind === 'bounty' ? scraped.kind : existing.kind
	const status = typeof scraped.status === 'string' && scraped.status.trim() ? scraped.status.trim() : existing.status
	const url = pickPreferredUrl(existing.url, scraped.url)

	return {
		...existing,
		id: existing.id,
		title: typeof existing.title === 'string' && existing.title.trim() ? existing.title : scraped.title,
		...(existingCreator ? {creator: existingCreator} : scrapedCreator ? {creator: scrapedCreator} : {}),
		...(rewardText ? {rewardText} : {}),
		...(existing.budgetText ? {budgetText: existing.budgetText} : scraped.budgetText ? {budgetText: scraped.budgetText} : {}),
		...(kind ? {kind} : {}),
		...(existing.platform ? {platform: existing.platform} : scraped.platform ? {platform: scraped.platform} : {}),
		...(existingPoster ? {posterUrl: existingPoster} : scrapedPoster ? {posterUrl: scrapedPoster} : {}),
		...(status ? {status} : {}),
		url
	}
}

export function mergeScrapedCampaigns(existingDeals, scrapedDeals, opts = {}) {
	const existing = Array.isArray(existingDeals) ? existingDeals.filter(d => d && typeof d === 'object') : []
	const minScrapedDeals = typeof opts.minScrapedDeals === 'number' && opts.minScrapedDeals >= 0 ? opts.minScrapedDeals : DEFAULT_MIN_SCRAPED_DEALS
	const maxNewDeals = typeof opts.maxNewDeals === 'number' && opts.maxNewDeals >= 0 ? opts.maxNewDeals : DEFAULT_MAX_NEW_DEALS
	const maxTotalDeals = typeof opts.maxTotalDeals === 'number' && opts.maxTotalDeals > 0 ? opts.maxTotalDeals : DEFAULT_MAX_TOTAL_DEALS

	const validScraped = []
	const seenScrapedIds = new Set()
	const seenScrapedTitles = new Set()
	for (const candidate of Array.isArray(scrapedDeals) ? scrapedDeals : []) {
		if (isBogusDeal(candidate)) continue
		const id = typeof candidate.id === 'string' ? candidate.id.trim() : ''
		const titleKey = normalizeTitleKey(candidate.title)
		if ((id && seenScrapedIds.has(id)) || (titleKey && seenScrapedTitles.has(titleKey))) continue
		if (id) seenScrapedIds.add(id)
		if (titleKey) seenScrapedTitles.add(titleKey)
		validScraped.push(candidate)
	}

	if (validScraped.length === 0) {
		return {deals: [...existing], changed: false, skippedReason: 'no_valid_scraped_deals'}
	}

	const existingCrCount = existing.filter(isContentRewardsDeal).length
	if (existingCrCount > 0 && validScraped.length < minScrapedDeals) {
		return {deals: [...existing], changed: false, skippedReason: 'below_min_threshold'}
	}

	const nextDeals = existing.map(d => ({...d}))
	const indexById = new Map()
	const indexByTitle = new Map()
	for (let i = 0; i < nextDeals.length; i += 1) {
		const deal = nextDeals[i]
		if (typeof deal.id === 'string' && deal.id.trim()) indexById.set(deal.id.trim(), i)
		const titleKey = normalizeTitleKey(deal.title)
		if (titleKey) indexByTitle.set(titleKey, i)
	}

	let addedCount = 0
	for (const scraped of validScraped) {
		const id = typeof scraped.id === 'string' ? scraped.id.trim() : ''
		const titleKey = normalizeTitleKey(scraped.title)
		const existingIdx = (id && indexById.has(id) ? indexById.get(id) : undefined) ?? (titleKey && indexByTitle.has(titleKey) ? indexByTitle.get(titleKey) : undefined)
		if (existingIdx !== undefined) {
			nextDeals[existingIdx] = mergeDeal(nextDeals[existingIdx], scraped)
			continue
		}
		if (addedCount < maxNewDeals && nextDeals.length < maxTotalDeals) {
			const cleanDeal = {...scraped}
			nextDeals.push(cleanDeal)
			const newIdx = nextDeals.length - 1
			if (id) indexById.set(id, newIdx)
			if (titleKey) indexByTitle.set(titleKey, newIdx)
			addedCount += 1
		}
	}

	const changed = JSON.stringify(nextDeals) !== JSON.stringify(existing)
	return {deals: nextDeals, changed, skippedReason: changed ? null : 'unchanged'}
}

export function parseDiscoverCards(html) {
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
			const rawTitle = ariaMatch?.[1] ? stripTags(ariaMatch[1]) : innerText
			const title = rawTitle.replace(/\s+/g, ' ').trim().slice(0, 140)
			if (title.length >= 4 && !CTA_TITLE_RE.test(title)) {
				const imgMatch = /<img[^>]*src=["'](https:\/\/crusercontent\.com\/[^"']+)["']/i.exec(rawInner)
				if (!imgMatch?.[1]) {
					match = anchorRe.exec(html)
					continue
				}
				seen.add(href)
				const poolMatch = /\$\s?[\d,]+(?:\.\d+)?[KM]?\s*pool/i.exec(innerText)
				const rateMatch = /\$\s?[\d,]+(?:\.\d+)?\s*(?:\/\s*1k|per\s*1k)/i.exec(innerText)
				const rewardText = (rateMatch?.[0] ?? poolMatch?.[0])?.trim()
				const kind = poolMatch ? 'pool' : rateMatch ? 'rate' : undefined
				const candidate = {
					id: `cr-${href.slice(-12)}`,
					title,
					creator: 'Content Rewards',
					...(rewardText ? {rewardText} : {}),
					...(kind ? {kind} : {}),
					posterUrl: imgMatch[1],
					status: 'Accepting clips',
					url: `https://contentrewards.com${href}`
				}
				if (!isBogusDeal(candidate)) {
					deals.push(candidate)
				}
			}
		}
		match = anchorRe.exec(html)
	}
	return deals.slice(0, 12)
}

async function readExistingCampaigns(filePath) {
	try {
		const raw = await readFile(filePath, 'utf8')
		const parsed = JSON.parse(raw)
		if (parsed && typeof parsed === 'object' && Array.isArray(parsed.deals)) {
			return {exists: true, deals: parsed.deals}
		}
		return {exists: true, deals: []}
	} catch (err) {
		if (err && typeof err === 'object' && err.code === 'ENOENT') {
			return {exists: false, deals: []}
		}
		throw err
	}
}

async function writeCampaignsAtomic(filePath, payload) {
	const tmpPath = `${filePath}.${randomUUID()}.tmp`
	try {
		await writeFile(tmpPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
		await rename(tmpPath, filePath)
	} catch (err) {
		await rm(tmpPath, {force: true}).catch(() => undefined)
		throw err
	}
}

async function main() {
	const existing = await readExistingCampaigns(OUTPUT_PATH)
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

	if (!existing.exists && existing.deals.length === 0) {
		const starter = mergeScrapedCampaigns(FALLBACK_DEALS, liveDeals, {minScrapedDeals: 1})
		await writeCampaignsAtomic(OUTPUT_PATH, {
			updatedAt: new Date().toISOString(),
			deals: starter.deals
		})
		console.log(`[update-campaigns] Initialized campaigns.json with ${starter.deals.length} deals.`)
		return
	}

	const merged = mergeScrapedCampaigns(existing.deals, liveDeals)
	if (!merged.changed) {
		console.log(`[update-campaigns] Keeping existing campaigns.json unchanged (${merged.skippedReason}).`)
		return
	}

	await writeCampaignsAtomic(OUTPUT_PATH, {
		updatedAt: new Date().toISOString(),
		deals: merged.deals
	})
	console.log(`[update-campaigns] Updated campaigns.json (${existing.deals.length} -> ${merged.deals.length} deals).`)
}

const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
if (isMain) {
	await main()
}
