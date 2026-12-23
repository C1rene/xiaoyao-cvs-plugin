import utils from '../model/mys/utils.js';
import Common from "../components/Common.js";
import gsCfg from '../model/gsCfg.js';
import User from "../model/user.js"
import { cancelText, takeDeleteChoice } from '../model/skDeleteMenu.js'

export const rule = {
	userInfo: {
		reg: "^#*(ck|stoken|cookie|cookies)查询$"
	},
	gclog: {
		reg: "^#*(?:(?:刷新|更新)抽卡(?:链接|记录)?|获取抽卡(?:链接|记录)?|导出抽卡记录)$"
	},
	mytoken: {
		reg: /^#*我的stoken$/i
	},
	delStoken: {
		reg: /^#*删除(?:我的)?(?:stoken|sk)(?:\s+(\d+))?$/i
	},
	cookiesDocHelp: {
		reg: /^(?:[#*%％，,]?(?:原神|星铁|绝区零|星布)?(?:sk|stoken)(?:帮助|教程)|#*(?:米游社|cookies|stoken)(?:帮助|教程|绑定))$/i
	},
	updCookie: {
		reg: "^#*(原神|星铁|绝区零|未定|崩三|崩二|星布|因缘)?(刷新|更新|获取)(c|C)(oo)?k(ie)?$"
	}
}
const _path = process.cwd();
const YamlDataUrl = `${_path}/plugins/xiaoyao-cvs-plugin/data/yaml`;
export async function userInfo(e, {
	render
}) {
	let user = new User(e);
	await e.reply("正在获取已绑定账号信息请稍等...")
	const accountIds = new Set()
	const sumData = await user.getCkData(accountIds)
	if (Object.keys(sumData).length == 0) {
		await e.reply("未获取到已绑定的游戏账号信息~")
		return true;
	}
	const now = new Date()
	const pad = n => String(n).padStart(2, '0')
	const day = `${now.getFullYear()}年${pad(now.getMonth() + 1)}月${pad(now.getDate())}日 ${pad(now.getHours())}:${pad(now.getMinutes())} 星期${'日一二三四五六'[now.getDay()]}`
	return await Common.render(`user/userInfo`, {
		ltuid: [...accountIds].join('、'),
		save_id: e.user_id,
		day,
		sumData
	}, {
		e,
		render,
		scale: 1.2
	})
}

// 原神抽卡记录：按米游社账号互斥，与 QQ 号和游戏 UID 无关。
const activeGclogLtuids = new Set()

async function getGsLtuids(e, user) {
	const { cookie } = await user.getCookie(e)
	const record = user.getStoken(e.user_id)
	const ltuids = new Set()
	function add(value) {
		const id = String(value ?? '').trim()
		if (/^\d+$/.test(id)) ltuids.add(id)
	}
	// 同时锁定当前 SK 和已绑定 CK 对应的账号。
	add(record?.stuid)
	add(utils.getV2AccountId(cookie))
	return [...ltuids]
}

export async function gclog(e) {
	const user = new User(e)
	const ltuids = await getGsLtuids(e, user)
	if (!ltuids.length) {
		await e.reply("未找到绑定的米游社账号，请先发送【#扫码登录】")
		return true
	}

	if (ltuids.some(ltuid => activeGclogLtuids.has(ltuid))) {
		await e.reply("前置更新进行中，请勿重复触发")
		return true
	}

	for (const ltuid of ltuids) activeGclogLtuids.add(ltuid)
	try {
		return await runGclog(e, user)
	} finally {
		for (const ltuid of ltuids) activeGclogLtuids.delete(ltuid)
	}
}

async function runGclog(e, user) {
	let isGet = /导出|获取/.test(e.msg)
	if (!e.isPrivate && isGet) {
		await e.reply("请私聊发送")
		return true;
	}
	let authkey = await getAuthKey(e, user)
	if (!authkey) {
		return true;
	}
	let url = `https://public-operation-hk4e.mihoyo.com/gacha_info/api/getGachaLog?authkey_ver=1&sign_type=2&auth_appid=webview_gacha&init_type=301&gacha_id=fecafa7b6560db5f3182222395d88aaa6aaac1bc&timestamp=${Math.floor(Date.now() / 1000)}&lang=zh-cn&device_type=mobile&plat_type=ios&region=${e.region}&authkey=${encodeURIComponent(authkey)}&game_biz=hk4e_cn&gacha_type=301&page=1&size=5&end_id=0`
	await e.reply("抽卡记录获取中请稍等...")
	if (isGet) {
		await utils.replyMake(e, [`uid:${e.uid}`, url])
	} else {
		const gclog = (await import(`file://${_path}/plugins/genshin/model/gachaLog.js`)).default
		const originalMsg = e.msg
		const originalReply = e.reply
		const messages = []
		try {
			e.msg = url
			e.reply = msg => {
				// 只跳过重复的进度提示，校验失败时第一条可能就是错误信息。
				if (msg === "链接发送成功，数据获取中……") return
				const text = Array.isArray(msg) ? msg.join('') : msg
				if (text) messages.push(text)
			}
			await (new gclog(e)).logUrl()
		} finally {
			e.msg = originalMsg
			e.reply = originalReply
		}
		await e.reply(messages.join('\n') || '未收到抽卡记录更新结果，请稍后重试')
	}
	return true;
}
async function getAuthKey(e, user,data={
	auth_appid:'webview_gacha'
}) {
	e.region = utils.getServer(e.uid)
	if (!e.region) {
		await e.reply('仅支持国服原神抽卡记录')
		return false
	}
	let authkeyrow = await user.getData("authKey", data);
	if (!authkeyrow?.data?.authkey) {
		const message = String(authkeyrow?.message || '接口未返回有效数据，请稍后重试')
		await e.reply(`uid:${e.uid},authkey获取失败：` + (message.includes('登录失效') ? '请重新【#扫码登录】' : message))
		return false
	}
	return authkeyrow.data.authkey
}
export async function mytoken(e) {
	if (!e.isPrivate) {
		await e.reply("请私聊发送")
		return true;
	}
	let user = new User(e);
	await user.getCookie(e)
	const sk = user.getStoken(e.user_id)
	if (!sk.stoken) {
		await e.reply("您暂未绑定 Stoken，请先发送【#扫码登录】");
		return true;
	}
	await e.reply(`stuid=${sk.stuid};stoken=${sk.stoken};ltoken=${sk.ltoken};mid=${sk.mid};`)
	return true;
}

export async function cookiesDocHelp(e) {
	let user = new User(e);
	await e.reply(await user.docHelp());
	return true;
}

export async function delStoken(e) {
	const msg = (e.original_msg || e.msg || '').replace('＃', '#').trim()
	const match = rule.delStoken.reg.exec(msg)
	if (!match) return false
	if (match[1] !== undefined) {
		await e.reply('选择已失效，未删除任何 SK。')
		return true
	}
	return new User(e).delSytk(YamlDataUrl, e)
}

export async function replyDeleteSk(e, menu) {
	const choice = takeDeleteChoice(e, menu)
	if (!choice) {
		await e.reply(cancelText)
		return true
	}
	return new User(e).delSytk(YamlDataUrl, e, choice)
}
export async function updCookie(e) {
	const stoken = gsCfg.getUserStoken(e.user_id);
	let isGet = e.msg.includes("获取")
	if (!e.isPrivate && isGet) {
		await e.reply("请私聊发送")
		return true;
	}
	const sendMsg = []
	const originalReply = e.reply
	try {
		e.reply = msg => { sendMsg.push(msg) }
		await collectCookieReplies(e, stoken, isGet, sendMsg)
	} finally {
		e.reply = originalReply
	}
	await utils.replyMake(e, sendMsg)
	return true
}

async function collectCookieReplies(e, stoken, isGet, sendMsg) {
	const user = new User(e)
	// 小遥 YAML 以游戏 UID 为键，同一个米游社账号可能有多个游戏 UID。
	// 刷新时按 stuid 去重，避免同一账号重复 exchange、重复绑定 CK。
	const accountGroups = new Map();
	for (const [key, record] of Object.entries(stoken || {})) {
		if (!utils.isCnRecord(record, key)) continue;
		const accountKey = String(record.stuid);
		if (!accountGroups.has(accountKey)) accountGroups.set(accountKey, { record, keys: [] });
		accountGroups.get(accountKey).keys.push(key);
	}

	// SK 只取自小遥，genshin 负责校验和保存新 CK。
	const { default: GenshinMysApi } = await import('../../genshin/model/mys/mysApi.js')

	if (accountGroups.size === 0) {
		await e.reply("请先发送【#扫码登录】绑定账号")
		return
	}

	for (const [accountId, group] of accountGroups) {
		const record = group.record || {};
		const roleUid = String(record.uid || '');
		e.uid = roleUid || '1';
		e.region = roleUid ? utils.getServer(roleUid) : 'cn_gf01';

		const mid = String(record.mid || '').trim();
		const stokenValue = String(record.stoken || '').trim();
		if (!mid) {
			await e.reply(`账号:${accountId} 缺少 MID，无法生成完整 v2 CK。请重新【#扫码登录】以补齐 MID；原有 SK 已保留。`);
			continue;
		}
		if (!stokenValue) {
			await e.reply(`账号:${accountId} 缺少 Stoken，无法刷新 CK。`);
			continue;
		}

		// 保留国服 Passport 刷新流程。
		const cookies = `uid=${accountId}&stoken=${stokenValue}&mid=${mid}`;
		const [ltokenRes, cookieRes] = await Promise.all([
			user.getData("getLtoken", { cookies }, false),
			user.getData("bbsGetCookie", { cookies }, false)
		]);
		const ltoken = ltokenRes?.data?.ltoken || ltokenRes?.data?.token?.token;
		const cookieToken = cookieRes?.data?.cookie_token || cookieRes?.data?.token?.token;
		if (!ltoken || !cookieToken) {
			await e.reply(`账号:${accountId}，Token 交换失败：${ltokenRes?.message || cookieRes?.message || 'Ltoken/Cookie Token 返回不完整'}`);
			continue;
		}
		const newCookie = utils.buildV2Cookie({ ltuid: accountId, ltoken, cookieToken, mid });

		const updates = {};
		for (const key of group.keys) {
			stoken[key].ltoken = ltoken;
			updates[key] = stoken[key];
		}
		if (!gsCfg.saveBingStoken(e.user_id, updates)) {
			await e.reply(`账号:${accountId}，Stoken 保存失败，已停止刷新，请检查原有 YAML 文件。`)
			break
		}

		if (isGet) {
			sendMsg.push(`账号:${accountId}`, newCookie);
		} else {
			const userck = (await import(`file://${_path}/plugins/genshin/model/user.js`)).default;
			e.ck = newCookie;
			const saved = await (new userck(e)).bing();
			if (saved && GenshinMysApi?.ckRefreshCache) {
				GenshinMysApi.ckRefreshCache.set(String(accountId), {
					at: Date.now(),
					ret: {
						ok: true,
						ck: newCookie,
						ltuid: String(accountId),
						qq: e.user_id,
						ltoken,
						serverType: 'mys'
					}
				});
				GenshinMysApi.skScanCache = null;
			}
		}
	}
}
