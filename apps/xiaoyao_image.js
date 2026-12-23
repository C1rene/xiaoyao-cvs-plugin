import fs from "fs";
import {
	Cfg
} from "../components/index.js";
import { createAtlasCache } from '../components/AtlasCache.js'
import gsCfg from '../model/gsCfg.js'
import utils from "../model/mys/utils.js";
const _path = process.cwd();

const list = ["wuqi_tujian", "shiwu_tujian", "yuanmo_tujian", "mijin_tujian", "shengyiwu_tujian", "daoju_tujian"]
const reglist = ["(#|专武|武器|图鉴)", "(#|食物|特殊料理|特色|料理|食材|图鉴)", "(#|原魔|怪物|图鉴|信息)", "(#|秘境|信息|图鉴)", "(#|圣遗物|图鉴)",
	"(#|图鉴|道具)"
]
const directFolders = [...list, 'juese_tujian']
const patterns = reglist.map(pattern => new RegExp(pattern, 'g'))
const aliasPath = `${_path}/plugins/xiaoyao-cvs-plugin/resources/Atlas_alias/`
const cached = createAtlasCache()

function aliases(file) {
	return cached(aliasPath + file + '.yaml', () => {
		const rows = gsCfg.getfileYaml(aliasPath, file)
		const index = new Map()
		// 保留原表的匹配顺序，遇到重名沿用第一个结果。
		const add = (name, value) => {
			if (!index.has(name)) index.set(name, value)
		}
		for (const [title, values] of Object.entries(rows)) {
			if (file === 'Atlas_list') {
				for (const key of title.split('|')) add(key, values)
				continue
			}
			for (const value of values) {
				add(title, title)
				if (typeof value !== 'object') add(String(value), title)
				else for (const [item, names] of Object.entries(value || {})) {
					add(item, item)
					for (const name of names || []) add(name, item)
				}
			}
		}
		return index
	})
}

let pathPlus = `${_path}/plugins/xiaoyao-cvs-plugin/resources/xiaoyao-plus/`
export async function AtlasAlias(e) {
	if (!Cfg.get("Atlas.all")) {
		return false;
	}
	let reg = /#(.*)/;
	if (Cfg.get("sys.Atlas")) {
		reg = /#*(.*)图鉴/;
	}
	if (!reg.test(e.msg)) {
		return false;
	}
	if (await Atlas_list(e)) return true;
	if (await roleInfo(e)) return true;
	if (await getBasicEvent(e)) return true;
	if (await filePath(e)) return true;
	return send_Msg(e, "all", "");
}

async function getBasicEvent(e) {
	if (!/原牌|七圣召唤|七圣|动态|幻影/.test(e.msg)) return false; //为了避免抢夺其他指令
	let msg = e.msg.replace(/#|＃|信息|图鉴|原牌|七圣召唤|七圣|动态|幻影/g, "");
	let name, type;
	name = aliases('Basic_Event').get(msg) || aliases('wuqi_tujian').get(msg)
	type = `basicInfo_tujian/event`
	await send_Msg(e, type, name)
	return true;
}

/** 获取角色卡片的原图 */
export async function getBasicVoide(e) {
	if (!e.source) {
		return true
	}
	// 引用的消息不是自己的消息
	if (e.source.user_id !== e.self_id) {
		return true
	}
	// 引用的消息不是纯图片
	if (!/^\[图片]$/.test(e.source.message)) {
		return true
	}
	// 获取原消息
	let source
	if (e.isGroup) {
		source = (await e.group.getChatHistory(e.source.seq, 1)).pop()
	} else {
		source = (await e.friend.getChatHistory(e.source.time, 1)).pop()
	}
	if (source) {
		const key = `xiaoyao:basic:${source.message_id}`
		let video
		try {
			video = await redis.get(key)
		} catch {
			Bot.logger.warn('[图鉴] 读取动态缓存失败')
		}
		if (video && isVideoFile(video)) {
			await e.reply([segment.video(`file://${video}`)])
			return true
		}
		if (source.time) {
			let time = new Date()
			// 对at错图像的增加嘲讽...
			if (time / 1000 - source.time < 3600) {
				await e.reply([segment.image(process.cwd() + '/plugins/miao-plugin/resources/common/face/what.jpg')])
				return true
			}
		}
	}
	await e.reply('消息太过久远了，俺也忘了动态是啥了，下次早点来吧~')
	return true
}
export async function roleInfo(e) {
	let msg = e.msg.replace(/#|＃|信息|图鉴|命座|天赋|原牌|七圣召唤|七圣|动态|幻影/g, "");
	const Botcfg = (await import(`file://${_path}/plugins/genshin/model/gsCfg.js`)).default;
	const id = Botcfg.roleNameToID(msg)
	let type = 'juese_tujian';
	let name;
	if (["10000005", "10000007", "20000000"].includes(id+"")) {
		if (!["风主", "岩主", "雷主", "草主", "水主", "火主"].includes(msg)) {
			await e.reply("请选择：风主图鉴、岩主图鉴、雷主图鉴、草主图鉴、水主图鉴、火主图鉴");
			return true;
		}
		name = msg;
	} else {
		name = Botcfg.roleIdToName(id, true);
	}
	if (/原牌|七圣/.test(e.msg)) {
		if (!name) {
			name = aliases('yuanmo_tujian').get(msg)
		}
		type = `basicInfo_tujian/role/${name}`
	}
	if (!name) return false;
	await send_Msg(e, type, name)
	return true;
}

const filePath = async function (e) {
	const data = directFolders
	for (let [index, val] of data.entries()) {
		let msg = e.msg;
		if (index != data.length - 1) {
			msg = e.msg.replace(patterns[index], "");
		} else {
			msg = e.msg.replace(/#|＃|信息|图鉴|命座|天赋/g, "");
		}
		let path = `${pathPlus}${val}/${msg}.png`
		if (fs.existsSync(path)) {
			await e.reply(segment.image(`file://${path}`));
			return true;
		}
	}
}

function isVideoFile(path) {
	return path.endsWith('.mp4') && fs.statSync(path, { throwIfNoEntry: false })?.isFile()
}

const send_Msg = async function (e, type, name) {
	let path;
	if (type == "all") {
		for (let [index, val] of list.entries()) {
			name = e.msg.replace(patterns[index], "");
			let new_name = aliases(val).get(name)
			if (new_name) {
				name = new_name
				type = val;
				break;
			}
		}
	}
	path = `${pathPlus}${type}/${name}.png`
	if (!fs.existsSync(path)) {
		return false;
	}
	const video = path.replace(/\.png$/i, '.mp4')
	const hasVideo = isVideoFile(video)
	const asVideo = hasVideo && /动态|幻影/.test(e.msg)
	let sent
	try {
		const msg = asVideo ? segment.video(`file://${video}`) : segment.image(`file://${path}`)
		sent = await e.reply(msg)
	} catch {
		Bot.logger.error('[图鉴] 发送图鉴失败')
		return true
	}
	// 只有能被引用的图片且存在对应视频时才缓存。
	if (hasVideo && !asVideo && sent?.message_id != null) {
		try {
			await redis.set(`xiaoyao:basic:${sent.message_id}`, video, { EX: 10800 })
		} catch {
			Bot.logger.warn('[图鉴] 写入动态缓存失败')
		}
	}
	return true;
}
export async function Atlas_list(e) {
	const name = e.msg.replace(/#|井/g, "")
	const items = aliases('Atlas_list').get(name)
	if (!items) return false
	await utils.replyMake(e, [`当前选择【${name}】`, "请选择:\n" + items.join("\n")])
	return true
}
