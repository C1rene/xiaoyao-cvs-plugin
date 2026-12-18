import utils from '../model/mys/utils.js';
import {
	Cfg
} from "../components/index.js";
import moment from 'moment';
import fs from 'node:fs';
import YAML from 'yaml';
import Common from "../components/Common.js";
import gsCfg from '../model/gsCfg.js';
import User from "../model/user.js"

export const rule = {
	userInfo: {
		reg: "^#*(ck|stoken|cookie|cookies)查询$",
		describe: "已绑定账号信息查询"
	},
	gclog: {
		reg: "^#*(?:(?:刷新|更新)抽卡(?:链接|记录)?|(?:获取|导出)抽卡记录)$",
		describe: "更新抽卡记录"
	},
	gcPaylog: {
		reg: "^#*(刷新|更新|获取|导出)(充值|氪金)记录$",
		describe: "刷新充值记录"
	},
	srPaylog: {
		reg: "^(?:\\*(?:刷新|更新|获取|导出)(?:充值|氪金|古老梦华)记录|#*(?:(?:星铁|星穹铁道)(?:刷新|更新|获取|导出)(?:充值|氪金|古老梦华)记录|(?:刷新|更新|获取|导出)(?:(?:星铁|星穹铁道)(?:充值|氪金)|古老梦华)记录))$",
		describe: "刷新星穹铁道古老梦华记录"
	},
	mytoken: {
		reg: "^#*我的stoken$",
		describe: "查询绑定stoken"
	},
	bindStoken: {
		reg: "^(.*)stoken=(.*)$",
		describe: "绑定stoken"
	},
	bindLogin_ticket: {
		reg: "^(.*)login_ticket=(.*)$",
		describe: "绑定ck自动获取sk"
	},
	delStoken: {
		reg: "^#*删除(我的)*(stoken|sk)$",
		describe: "删除stoken数据"
	},
	cookiesDocHelp: {
		reg: "^#*(米游社|cookies|stoken|Stoken)(帮助|教程|绑定)$",
		describe: "查看Cookie与Stoken绑定帮助"
	},
	updCookie: {
		reg: "^#*(原神|星铁|绝区零|未定|崩三|崩二|星布|因缘)?(刷新|更新|获取)(c|C)(oo)?k(ie)?$",
		describe: "刷新cookie"
	}
}
const _path = process.cwd();
const YamlDataUrl = `${_path}/plugins/xiaoyao-cvs-plugin/data/yaml`;
export async function userInfo(e, {
	render
}) {
	let user = new User(e);
	e.reply("正在获取已绑定账号信息请稍等...")
	let sumData = await user.getCkData()
	let week = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
	let day = moment(new Date()).format("yyyy年MM月DD日 HH:mm") + " " + week[new Date().getDay()];
	if (Object.keys(sumData).length == 0) {
		e.reply("未获取到已绑定的游戏账号信息~")
		return true;
	}
	let ck = "";
	if (e.cookie) {
		ck = await utils.getCookieMap(e.cookie);
		ck = ck?.get("ltuid_v2") || ck?.get("account_id_v2") || ck?.get("ltuid") || ck?.get("account_id")
	}
	return await Common.render(`user/userInfo`, {
		uid: e.user_id,
		ltuid: ck || e.user_id,
		save_id: e.user_id,
		day,
		sumData
	}, {
		e,
		render,
		scale: 1.2
	})
}
let configData = gsCfg.getfileYaml(`${_path}/plugins/xiaoyao-cvs-plugin/config/`, "config");
export async function gcPaylog(e) {
	let user = new User(e);
	await user.cookie(e)
	let redis_Data = await redis.get(`xiaoyao:gcPaylog:${e.user_id}`);
	if (redis_Data) {
		let time = redis_Data * 1 - Math.floor(Date.now() / 1000);
		e.reply(`请求过快,请${time}秒后重试...`);
		return true;
	}
	let isGet = /导出|获取/.test(e.msg)
	if (!e.isPrivate && isGet) {
		e.reply("请私聊发送")
		return true;
	}
	let authkey = await getAuthKey(e, user, { auth_appid: 'csc', game_biz: 'hk4e_cn' })
	if (!authkey) {
		return true;
	}
	let url = `https://webstatic.mihoyo.com/event/user-game-search/hk4e/index.html?selfquery_type=3&lang=zh-cn&sign_type=2&auth_appid=csc&game_biz=hk4e_cn&authkey_ver=1&authkey=${encodeURIComponent(authkey)}&app_client=bbs&type=3&size=6&region=${e.region}&end_id=`
	e.msg = url
	let sendMsg = [];
	e.reply("充值记录获取中请稍等...")
	e._reply = e.reply;
	e.reply = (msg) => {
		sendMsg.push(msg)
	}
	if (isGet) {
		sendMsg = [...sendMsg, ...[1, `uid:${e.uid}`, e.msg]]
	} else {
		let time = (configData.gclogEx || 5) * 60
		redis.set(`xiaoyao:gcPaylog:${e.user_id}`, Math.floor(Date.now() / 1000) + time, { //数据写入缓存避免重复请求
			EX: time
		});
		let { payLog } = (await import(`file://${_path}/plugins/genshin/apps/payLog.js`))
		let pl = new payLog()
		e.isGroup = false
		pl.e = e
		await pl.getAuthKey(e)
		e._reply(sendMsg[1])
		return true
	}
	await utils.replyMake(e, sendMsg, 1)
	return true;
}
export async function srPaylog(e) {
	let user = new User(e);

	let srData = await resolveSrPayRole(e, user);
	if (!srData) {
		e.reply("未找到已绑定的星穹铁道账号，请确认已绑定stoken且该米游社账号下存在星铁角色");
		return true;
	}

	await user.cookie(e);
	e.uid = String(srData.uid);
	e.region = srData.region || getSrServer(srData.uid);

	let redis_Data = await redis.get(`xiaoyao:srPaylog:${e.user_id}`);
	if (redis_Data) {
		let time = redis_Data * 1 - Math.floor(Date.now() / 1000);
		e.reply(`请求过快,请${time}秒后重试...`);
		return true;
	}

	let isGet = /导出|获取/.test(e.msg);
	if (!e.isPrivate && isGet) {
		e.reply("请私聊发送");
		return true;
	}

	let authkey = await getSrPayAuthKey(e, user, srData);
	if (!authkey) {
		return true;
	}

	let url = `https://webstatic.mihoyo.com/hkrpg/event/self-help-query/index.html?selfquery_type=3&lang=zh-cn&sign_type=2&auth_appid=csc&game_biz=hkrpg_cn&authkey_ver=1&authkey=${encodeURIComponent(authkey)}&app_client=bbs&type=3&size=6&region=${e.region}&end_id=`;
	e.msg = url;

	let sendMsg = [];
	e.reply("星铁充值记录获取中请稍等...");
	e._reply = e.reply;
	e.reply = (msg) => {
		sendMsg.push(msg);
	};

	if (isGet) {
		sendMsg = [...sendMsg, ...[1, `uid:${e.uid}`, e.msg]];
	} else {
		let time = (configData.gclogEx || 5) * 60;
		redis.set(`xiaoyao:srPaylog:${e.user_id}`, Math.floor(Date.now() / 1000) + time, {
			EX: time
		});

		let { srPayLog } = (await import(`file://${_path}/plugins/genshin/apps/srPayLog.js`))
		let pl = new srPayLog()
		e.isGroup = false
		pl.e = e
		await pl.getAuthKey()
		if (sendMsg[1]) e._reply(sendMsg[1])
		return true
	}

	await utils.replyMake(e, sendMsg, 1);
	return true;
}

async function resolveSrPayRole(e, user) {
	let stoken = await gsCfg.getUserStoken(e.user_id);
	let entries = Object.entries(stoken || {}).map(([key, value]) => ({
		...(value || {}),
		_tokenKey: key
	})).filter(item => item?.stoken && item?.stuid);

	if (entries.length === 0) return false;

	// 优先使用绑定记录中的游戏业务标识，不能仅凭 prod_ 判断星铁：
	// 绝区零与星铁可能使用相同的服务器 region。
	let srUid = String(e?.user?._games?.sr?.uid || await redis.get(`Yz:starrail:mys:qq-uid:${e.user_id}`) || '');
	let srData = entries.find(item => {
		let gameBiz = String(item?.game_biz || '').toLowerCase();
		let region = String(item?.region || '').toLowerCase();
		return gameBiz === 'hkrpg_cn' || region === 'hkrpg_cn';
	});

	// 兼容没有 game_biz 的旧记录：只有明确的星铁 UID 映射才能作为依据。
	if (!srData && srUid) {
		srData = entries.find(item => String(item.uid || item._tokenKey) === srUid);
	}
	if (srData) {
		let uid = String(srData.uid || srData._tokenKey);
		return {
			...srData,
			uid,
			_tokenUid: uid
		};
	}

	let tokenData = entries[0];
	let tokenUid = String(tokenData.uid || tokenData._tokenKey || '');

	if (srUid) {
		let sameUid = entries.find(item => String(item.uid || item._tokenKey) === srUid);
		let source = sameUid || tokenData;
		return {
			...source,
			uid: srUid,
			region: getSrServer(srUid),
			_tokenUid: String(source.uid || source._tokenKey || tokenUid)
		};
	}

	let oldUid = e.uid;
	let oldRegion = e.region;
	let oldCookie = e.cookie;
	let oldCookies = e.cookies;
	try {
		e.uid = tokenUid;
		e.region = getServer(tokenUid);

		let cookies = `uid=${tokenData.stuid}&stoken=${tokenData.stoken}`;
		if (tokenData?.mid) cookies += `&mid=${tokenData.mid}`;
		let ckData = { cookies, isOs: String(tokenUid)[0] > '5' };
		if (ckData.isOs) ckData.method = 'post';

		let ckRes = await user.getData("bbsGetCookie", ckData, false);
		if (!ckRes?.data?.cookie_token) return false;

		e.cookie = utils.buildV2Cookie({ ltuid: tokenData.stuid, ltoken: tokenData.ltoken || '', cookieToken: ckRes.data.cookie_token, mid: tokenData.mid });

		let forum = user.getDataList?.("崩坏星穹铁道")?.[0];
		if (!forum) return false;

		let roleRes = await user.getData("userGameInfo", forum, false);
		let roles = roleRes?.data?.list || [];
		if (roles.length === 0) return false;

		let knownUids = new Set(entries.map(item => String(item.uid || item._tokenKey || '')));
		let role = roles.find(item => knownUids.has(String(item?.game_uid || ''))) || roles[0];
		if (!role?.game_uid) return false;

		return {
			...tokenData,
			uid: String(role.game_uid),
			region: role.region || getSrServer(role.game_uid),
			region_name: role.region_name,
			_tokenUid: tokenUid
		};
	} catch (err) {
		Bot.logger?.debug?.(`[星铁充值] 读取星铁角色失败：${err?.message || err}`);
		return false;
	} finally {
		e.uid = oldUid;
		e.region = oldRegion;
		e.cookie = oldCookie;
		e.cookies = oldCookies;
	}
}

function getSrServer(uid) {
	switch (String(uid).slice(0, -8)) {
		case '1':
		case '2':
			return 'prod_gf_cn';
		case '5':
			return 'prod_qd_cn';
		case '6':
			return 'prod_official_usa';
		case '7':
			return 'prod_official_euro';
		case '8':
		case '18':
			return 'prod_official_asia';
		case '9':
			return 'prod_official_cht';
	}
	return 'prod_gf_cn';
}

async function getSrPayAuthKey(e, user, srData = {}) {
	let targetUid = String(srData.uid || e.uid);
	let targetRegion = srData.region || e.region || getSrServer(targetUid);
	let tokenUid = String(srData._tokenUid || targetUid);

	let oldUid = e.uid;
	let oldRegion = e.region;
	let oldCookies = e.cookies;
	let authkeyrow;
	try {
		e.uid = tokenUid;
		e.region = getServer(tokenUid);
		authkeyrow = await user.getData("authKey", {
			auth_appid: "csc",
			game_biz: "hkrpg_cn",
			game_uid: targetUid,
			region: targetRegion
		}, false);
	} finally {
		e.uid = oldUid;
		e.region = oldRegion;
		e.cookies = oldCookies;
	}

	if (!authkeyrow?.data) {
		e.reply(`uid:${targetUid},星铁authkey获取失败：` + (authkeyrow?.message?.includes("登录失效") ? "请重新绑定stoken" : (authkeyrow?.message || "未知错误")));
		return false;
	}

	return authkeyrow.data["authkey"];
}

// 原神抽卡记录：按米游社账号互斥，与 QQ 号和游戏 UID 无关。
const activeGclogLtuids = new Set()

async function getGclogLtuids(e, user) {
	const { cookie } = await user.getCookie(e)
	const record = user.getStoken(e.user_id)
	const ltuids = new Set()
	function add(value) {
		const id = String(value ?? '').trim()
		if (/^\d+$/.test(id)) ltuids.add(id)
	}
	// 兼容当前选中的账号记录与已有绑定的账号标识。
	add(record?.stuid || record?.ltuid || record?.ltuid_v2)
	if (typeof cookie === 'string' && cookie) {
		const map = await utils.getCookieMap(cookie)
		add(map.get('ltuid_v2') || map.get('account_id_v2') || map.get('ltuid') || map.get('account_id'))
	}
	return [...ltuids]
}

export async function gclog(e) {
	const user = new User(e)
	const ltuids = await getGclogLtuids(e, user)
	if (!ltuids.length) {
		await e.reply("未找到绑定的米游社账号，请先绑定账号")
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
	await user.cookie(e)
	let redis_Data = await redis.get(`xiaoyao:gclog:${e.user_id}`);
	if (redis_Data) {
		let time = redis_Data * 1 - Math.floor(Date.now() / 1000);
		e.reply(`请求过快,请${time}秒后重试...`);
		return true;
	}
	let isGet = /导出|获取/.test(e.msg)
	if (!e.isPrivate && isGet) {
		e.reply("请私聊发送")
		return true;
	}
	let authkey = await getAuthKey(e, user)
	if (!authkey) {
		return true;
	}
	let url = `https://public-operation-hk4e.mihoyo.com/gacha_info/api/getGachaLog?authkey_ver=1&sign_type=2&auth_appid=webview_gacha&init_type=301&gacha_id=fecafa7b6560db5f3182222395d88aaa6aaac1bc&timestamp=${Math.floor(Date.now() / 1000)}&lang=zh-cn&device_type=mobile&plat_type=ios&region=${e.region}&authkey=${encodeURIComponent(authkey)}&game_biz=hk4e_cn&gacha_type=301&page=1&size=5&end_id=0`
	e.msg = url
	let sendMsg = [];
	e.reply("抽卡记录获取中请稍等...")
	e._reply = e.reply;
	e.reply = (msg) => {
		sendMsg.push(msg)
	}
	if (isGet) {
		sendMsg = [...sendMsg, ...[1, `uid:${e.uid}`, e.msg]]
	} else {
		const gclog = (await import(`file://${_path}/plugins/genshin/model/gachaLog.js`)).default
		await (new gclog(e)).logUrl()
	}
	await utils.replyMake(e, sendMsg, 1)
	let time = (configData.gclogEx || 5) * 60
	redis.set(`xiaoyao:gclog:${e.user_id}`, Math.floor(Date.now() / 1000) + time, { //数据写入缓存避免重复请求
		EX: time
	});
	return true;
}
async function getAuthKey(e, user,data={
	auth_appid:'webview_gacha'
}) {
	if (!e.uid) {
		e.uid = e?.runtime?.user?._regUid
	}
	e.region = getServer(e.uid)
	let authkeyrow = await user.getData("authKey", data);
	if (!authkeyrow?.data) {
		e.reply(`uid:${e.uid},authkey获取失败：` + (authkeyrow.message.includes("登录失效") ? "请重新绑定stoken" : authkeyrow.message))
		return false;
	}
	return authkeyrow.data["authkey"];
}
export async function mytoken(e) {
	if (!e.isPrivate) {
		e.reply("请私聊发送")
		return true;
	}
	let user = new User(e);
	await user.getCookie(e)
	let ck = await user.getStoken(e.user_id)
	let sendMsg = `stuid=${ck.stuid};stoken=${ck.stoken};ltoken=${ck.ltoken};`;
	if (ck?.mid) sendMsg += `mid=${ck?.mid};`
	if (sendMsg.includes("undefined")) {
		e.reply("您暂未绑定stoken");
		return true;
	}
	e.reply(sendMsg)
	return true;
}

export async function bindLogin_ticket(e) {
	if (!e.isPrivate) {
		e.reply("请私聊发送")
		return true;
	}
	let user = new User(e);
	let ckMap = await utils.getCookieMap(e.original_msg.replace(/'|"/g, ""))
	let stuid = ckMap?.get("login_uid") || ckMap?.get("ltuid_v2") || ckMap?.get("account_id_v2") || ckMap?.get("ltuid") || ckMap?.get("account_id");
	if (ckMap && Cfg.get("ck.sk")) {
		let res = await user.getData("bbsStoken", {
			loginUid: stuid,
			loginTicket: ckMap.get("login_ticket"),
		})
		if (res?.retcode === 0) {
			e.stuid = stuid;
			await user.seachUid(res)
		}
	}
	return false;
}

export async function bindStoken(e, uid = '', hideUidOutput = false, existingCookieToken = '') {
	if (!e.isPrivate) {
		e.reply("请私聊发送")
		return true;
	}
	let msg = e.msg;
	let user = new User(e);
	await user.cookie(e)
	e.uid = uid || e.uid
	e.region = getServer(e.uid)
	e.cks = msg.replace(/;/g, '&').replace(/stuid/, "uid")
	e.sk = await utils.getCookieMap(msg)
	let isOs = String(e.uid || '').charAt(0) > '5';
	// QR 登录阶段已成功 exchange type=4 时直接复用结果，避免再次交换造成偶发失败。
	let res = existingCookieToken
		? { retcode: 0, data: { cookie_token: existingCookieToken } }
		: await user.getData("bbsGetCookie", { cookies: e.cks, isOs }, false)
	if (!res?.data) {
		e.uid = "64"
		e.region = getServer(e.uid)
		res = await user.getData("bbsGetCookie", { cookies: e.cks, isOs: true, method: 'post' }, false)
		if (!res?.data) {
			await e.reply(`绑定Stoken失败，异常：${res?.message}\n请发送【stoken帮助】查看配置教程重新配置~`);
			return false;
		} else {
				return await user.seachUid(res, hideUidOutput);
		}
	}
	return await user.seachUid(res, hideUidOutput);
}
export async function cookiesDocHelp(e) {
	let user = new User(e);
	e.reply(`【${e.msg.replace(/帮助|教程|绑定/g, "")}帮助】${await user.docHelp(e.msg)}`);
	return true;
}

export async function delStoken(e) {
	let user = new User(e);
	e.msg = e.msg.replace(/#|删除|我的/g, "");
	await user.delSytk(YamlDataUrl, e)
	return true;
}
export async function updCookie(e) {
	let stoken = await gsCfg.getUserStoken(e.user_id);
	let isGet = e.msg.includes("获取")
	if (!e.isPrivate && isGet) {
		e.reply("请私聊发送")
		return true;
	}
	let user = new User(e);
	let sendMsg = [];
	e._reply = e.reply;
	e.reply = (msg) => { sendMsg.push(msg) };

	// 小遥 YAML 以游戏 UID 为键，同一个米游社账号可能有多个游戏 UID。
	// 刷新时按 stuid 去重，避免同一账号重复 exchange、重复绑定 CK。
	const accountGroups = new Map();
	for (const [key, record] of Object.entries(stoken || {})) {
		if (!record?.stuid || !record?.stoken) continue;
		const accountKey = String(record.stuid);
		if (!accountGroups.has(accountKey)) accountGroups.set(accountKey, { record, keys: [] });
		accountGroups.get(accountKey).keys.push(key);
	}

	// 国际服 Stoken 由 Genshin 绑定管理；同时补入仅存在于 Genshin YAML 的账号。
	// 小遥本地已有的 Stuid 分组及其去重策略保持不变。
	let GenshinCfg = null;
	let GenshinMysApi = null;
	let genshinStokens = {};
	try {
		const [cfgModule, apiModule] = await Promise.all([
			import(`file://${_path}/plugins/genshin/model/Cfg.js`),
			import(`file://${_path}/plugins/genshin/model/mys/mysApi.js`)
		]);
		GenshinCfg = cfgModule.default;
		GenshinMysApi = apiModule.default;
		genshinStokens = await GenshinCfg.getsks(false, e.user_id, false, true) || {};
	} catch (error) {
		logger.warn(`[CK手动刷新] 读取 Genshin Stoken 数据失败：${error?.message || error}`);
	}

	const genshinByStuid = new Map();
	for (const item of Object.values(genshinStokens || {})) {
		if (!item?.stuid || !item?.stoken) continue;
		const accountId = String(item.stuid);
		if (!genshinByStuid.has(accountId)) genshinByStuid.set(accountId, item);
	}
	for (const [accountId, genshinRecord] of genshinByStuid) {
		if (accountGroups.has(accountId)) {
			accountGroups.get(accountId).genshinRecord = genshinRecord;
		} else {
			accountGroups.set(accountId, {
				record: genshinRecord,
				keys: [],
				genshinRecord,
				source: 'genshin'
			});
		}
	}

	if (accountGroups.size === 0) {
		e.reply("请先绑定stoken\n发送【stoken帮助】查看配置教程")
		await utils.replyMake(e, sendMsg, 0)
		return true;
	}

	for (const [accountId, group] of accountGroups) {
		const record = group.record || {};
		const genshinRecord = group.genshinRecord || null;
		// Genshin 的服别解析结果优先用于判断国际服；解析不明确时交给 Genshin 交换器安全判定。
		const useGenshinExchange = genshinRecord
			? genshinRecord.type !== 'mys'
			: record.type === 'hoyolab';
		const sourceRecord = useGenshinExchange && genshinRecord ? genshinRecord : record;
		const roleUid = String(sourceRecord.uid || record.uid || '');
		e.uid = roleUid || '1';
		e.region = roleUid ? getServer(roleUid) : 'cn_gf01';

		const mid = String(sourceRecord.mid || record.mid || genshinRecord?.mid || '').trim();
		const stokenValue = String(sourceRecord.stoken || record.stoken || genshinRecord?.stoken || '').trim();
		if (!mid) {
			e.reply(`账号:${accountId} 缺少 MID，无法生成完整 v2 CK。请重新绑定 Stoken 以补齐 MID；原有 SK 已保留。`);
			continue;
		}
		if (!stokenValue) {
			e.reply(`账号:${accountId} 缺少 Stoken，无法刷新 CK。`);
			continue;
		}

		let ltoken = '';
		let cookieToken = '';
		let newCookie = '';
		let serverType = useGenshinExchange ? (genshinRecord?.type || record.type || '') : 'mys';

		if (useGenshinExchange) {
			if (!GenshinMysApi?.exchangeStoken) {
				e.reply(`账号:${accountId}，无法调用 Genshin 国际服 Stoken 交换能力，请检查 Genshin 插件。`);
				continue;
			}
			const fallbackRoles = group.keys.map(key => {
				const role = stoken[key] || {};
				return {
					uid: String(role.uid || key),
					region: role.region || '',
					region_name: role.region_name || '',
					game_biz: role.game_biz || '',
					legacyType: role.legacyType || role.type || ''
				};
			});
			const roleRecords = genshinRecord?.roles?.length
				? genshinRecord.roles
				: (sourceRecord.roles?.length ? sourceRecord.roles : fallbackRoles);
			const exchangeRecord = {
				...sourceRecord,
				stuid: String(accountId),
				stoken: stokenValue,
				mid,
				sk: `stuid=${accountId};stoken=${stokenValue};mid=${mid};${sourceRecord.ltoken ? `ltoken=${sourceRecord.ltoken};` : ''}`,
				roles: roleRecords
			};
			const exchange = await GenshinMysApi.exchangeStoken(exchangeRecord, roleRecords);
			if (!exchange?.ok) {
				e.reply(`账号:${accountId}，${exchange?.reason || '国际服 Stoken 交换失败'}`);
				continue;
			}
			ltoken = exchange.ltoken;
			cookieToken = exchange.cookieToken;
			newCookie = exchange.ck;
			serverType = exchange.serverType || serverType;
		} else {
			// 国服沿用 Xiaoyao 原有 Passport type=2 / type=4 交换流程。
			const cookies = `uid=${accountId}&stoken=${stokenValue}&mid=${mid}`;
			const data = { cookies, isOs: false };
			const [ltokenRes, cookieRes] = await Promise.all([
				user.getData("getLtoken", { cookies }, false),
				user.getData("bbsGetCookie", data, false)
			]);
			ltoken = ltokenRes?.data?.ltoken || ltokenRes?.data?.token?.token;
			cookieToken = cookieRes?.data?.cookie_token || cookieRes?.data?.token?.token;
			if (!ltoken || !cookieToken) {
				e.reply(`账号:${accountId}，Token 交换失败：${ltokenRes?.message || cookieRes?.message || 'Ltoken/Cookie Token 返回不完整'}`);
				continue;
			}
			newCookie = utils.buildV2Cookie({ ltuid: accountId, ltoken, cookieToken, mid });
		}

		if (!ltoken || !cookieToken || !newCookie) {
			e.reply(`账号:${accountId}，Token 交换结果不完整，未保存 CK。`);
			continue;
		}

		// 本地 Xiaoyao 账号继续沿用原有保存/同步逻辑。
		// Genshin-only 账号及国际服只更新 Genshin Stoken Ltoken，避免把 Xiaoyao YAML 整体复制回去覆盖 Genshin 独有记录。
		if (group.keys.length > 0) {
			const updates = {};
			for (const key of group.keys) {
				stoken[key].ltoken = ltoken;
				updates[key] = stoken[key];
			}
			if (useGenshinExchange) {
				fs.writeFileSync(`${YamlDataUrl}/${e.user_id}.yaml`, YAML.stringify(stoken), 'utf8');
			} else {
				await gsCfg.saveBingStoken(e.user_id, updates);
			}
		}
		if ((useGenshinExchange || group.keys.length === 0) && GenshinCfg?.updateSkLtoken) {
			GenshinCfg.updateSkLtoken(accountId, ltoken);
		}

		if (isGet) {
			sendMsg.push(`账号:${accountId}`, newCookie);
		} else {
			const userck = (await import(`file://${_path}/plugins/genshin/model/user.js`)).default;
			e.ck = newCookie;
			e.msg = newCookie;
			e.raw_message = newCookie;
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
						serverType
					}
				});
				GenshinMysApi.skScanCache = null;
			}
		}
	}
	await utils.replyMake(e, sendMsg, 0);
	return true;
}

function getServer(uid) {
	switch (String(uid)[0]) {
		case '1':
		case '2':
			return 'cn_gf01'
		case '5':
			return 'cn_qd01'
		case '6':
			return 'os_usa'
		case '7':
			return 'os_euro'
		case '8':
			return 'os_asia'
		case '9':
			return 'os_cht'
	}
	return 'cn_gf01'
}