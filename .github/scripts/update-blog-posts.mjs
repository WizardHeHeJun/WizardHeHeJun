#!/usr/bin/env node
// 从博客 RSS 抓取最新文章，更新 README 中 BLOG-POST-LIST 标记之间的内容。
// 零第三方依赖：只用 Node 22 内置的 fetch / fs。

import { readFile, writeFile } from 'node:fs/promises';

const FEED_URL = process.env.FEED_URL ?? 'https://wizardhehejun.github.io/rss.xml';
const README = new URL('../../README.md', import.meta.url);
const MAX_POSTS = 5;
const START = '<!-- BLOG-POST-LIST:START -->';
const END = '<!-- BLOG-POST-LIST:END -->';

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodeEntities(input) {
	return input
		.replace(/&#(x?)([0-9a-fA-F]+);/g, (_, hex, num) =>
			String.fromCodePoint(parseInt(num, hex ? 16 : 10)),
		)
		.replace(/&([a-z]+);/gi, (match, name) => ENTITIES[name.toLowerCase()] ?? match);
}

function pickTag(block, tag) {
	const match = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'));
	if (!match) return '';
	return match[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim();
}

function plainText(input) {
	return decodeEntities(input.replace(/<[^>]+>/g, ''))
		.replace(/\s+/g, ' ')
		.trim();
}

const response = await fetch(FEED_URL, {
	headers: { 'user-agent': 'WizardHeHeJun-profile-readme-bot' },
});
if (!response.ok) {
	console.error(`Failed to fetch feed: ${response.status} ${response.statusText}`);
	process.exit(1);
}
const xml = await response.text();

// RSS 由 @astrojs/rss 生成，collection 顺序是文件名序而非时间序，这里按 pubDate 倒序重排。
const posts = [...xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi)]
	.map((match) => {
		const block = match[0];
		const date = new Date(pickTag(block, 'pubDate'));
		return {
			title: plainText(pickTag(block, 'title')),
			link: plainText(pickTag(block, 'link')),
			date,
		};
	})
	.filter((post) => post.title && post.link && !Number.isNaN(post.date.valueOf()))
	.sort((a, b) => b.date - a.date);

if (posts.length === 0) {
	console.error('No posts found in feed; leaving README unchanged.');
	process.exit(1);
}

const lines = posts.slice(0, MAX_POSTS).map((post) => {
	const title = post.title.replace(/([\[\]])/g, '\\$1');
	return `- [${title}](${post.link}) <sub>· ${post.date.toISOString().slice(0, 10)}</sub>`;
});

const readme = await readFile(README, 'utf8');
const start = readme.indexOf(START);
const end = readme.indexOf(END);
if (start === -1 || end === -1 || end < start) {
	console.error('README markers not found:', START, END);
	process.exit(1);
}

const next =
	readme.slice(0, start + START.length) + '\n' + lines.join('\n') + '\n' + readme.slice(end);

console.log(lines.join('\n'));

if (next === readme) {
	console.log('README already up to date.');
} else {
	await writeFile(README, next, 'utf8');
	console.log(`Updated README with ${lines.length} latest posts.`);
}
