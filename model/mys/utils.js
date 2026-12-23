import _ from 'lodash';
import { cnServer, getGameFromBiz, isDomesticContext, isDomesticUid } from '../../../genshin/model/mys/serverType.js'
export async function sleepAsync(sleepms) {
	return new Promise((resolve, reject) => {
		setTimeout(() => {
			resolve();
		}, sleepms)
	});
}

export function randomString(length) {
	let randomStr = '';
	for (let i = 0; i < length; i++) {
		randomStr += _.sample('abcdefghijklmnopqrstuvwxyz0123456789');
	}
	return randomStr;
}

export async function replyMake(e, messages) {
	const bot = e.bot || Bot
	let nickname = bot.nickname;
	if (e.isGroup && bot.getGroupMemberInfo) try {
		const info = await bot.getGroupMemberInfo(e.group_id, bot.uin)
		nickname = info.card || info.nickname
	} catch {}
	const entries = messages.map(message => ({ message, nickname, user_id: bot.uin }))
	const target = e.isGroup ? e.group : e.friend
	const forward = await target.makeForwardMsg(entries)
	await e.reply(forward)
}

// 原神抽卡与 Genshin 采用同一套官服、B 服和 UID 校验规则。
export function getServer(uid) {
	return uid ? cnServer(uid, 'gs') : ''
}

// 扫码存档以角色 UID 为键，暂未查到角色时以 stuid 为键。
export function isCnRecord(record, key) {
	if (record?.type !== 'mys' || !record.userId || !record.stuid || !record.stoken || !record.ltoken || !record.mid) return false
	const { uid, region, game_biz: biz } = record
	if (!region || !isDomesticContext(region, biz)) return false
	if (record.pendingRoleQuery === true) {
		return uid === '' && String(key) === String(record.stuid)
	}
	const game = getGameFromBiz(biz)
	return !!game && String(key) === String(uid) && isDomesticUid(uid, game)
}

export function selectStoken(records, uid) {
	const current = records?.[uid]
	if (current) return isCnRecord(current, uid) ? current : {}
	for (const [key, item] of Object.entries(records || {})) {
		if (isCnRecord(item, key)) return item
	}
	return {}
}
export function buildV2Cookie({ ltuid, ltoken, cookieToken, mid }) {
	const accountId = String(ltuid ?? '').trim();
	const ltokenValue = String(ltoken ?? '').trim();
	const cookieTokenValue = String(cookieToken ?? '').trim();
	const midValue = String(mid ?? '').trim();
	return `ltuid_v2=${accountId};account_id_v2=${accountId};cookie_token_v2=${cookieTokenValue};ltoken_v2=${ltokenValue};ltmid_v2=${midValue};account_mid_v2=${midValue};`;
}

export function getV2AccountId(cookie) {
	const text = String(cookie || '')
	return text.match(/(?:^|;)\s*ltuid_v2\s*=\s*(\d+)\s*(?:;|$)/)?.[1]
		|| text.match(/(?:^|;)\s*account_id_v2\s*=\s*(\d+)\s*(?:;|$)/)?.[1]
}

export default {
	sleepAsync,
	getServer,
	isCnRecord,
	selectStoken,
	replyMake,
	randomString,
	getV2AccountId,
	buildV2Cookie
}
