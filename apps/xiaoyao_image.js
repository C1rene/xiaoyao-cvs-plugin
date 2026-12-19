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
	send_Msg(e, type, name)
	return true;
}

/** 获取角色卡片的原图 */
export async function getBasicVoide(e) {
	if (!e.hasReply && !e.source) {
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
		let imgPath = await redis.get(`xiaoyao:basic:${source.message_id}`)
		if (imgPath) {
			e.reply([segment.video(`file://${imgPath}`)])
			return true
		}
		if (source.time) {
			let time = new Date()
			// 对at错图像的增加嘲讽...
			if (time / 1000 - source.time < 3600) {
				e.reply([segment.image(process.cwd() + '/plugins/miao-plugin/resources/common/face/what.jpg')])
				return true
			}
		}
	}
	e.reply('消息太过久远了，俺也忘了动态是啥了，下次早点来吧~')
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
			e.reply("请选择：风主图鉴、岩主图鉴、雷主图鉴、草主图鉴、水主图鉴、火主图鉴");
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
	send_Msg(e, type, name)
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
			e.reply(segment.image(`file://${path}`));
			return true;
		}
	}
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
	let msg = segment.image(`file://${path}`)
	try {
		if (/动态|幻影/.test(e.msg)) msg = segment.video(`file://${path.replace(/\.png|\.jpg/, '.mp4')}`)
	} catch (error) {
		Bot.logger.error(`发送七圣动态数据失败:` + error)
		// error
	}
	let { message_id } = await e.reply(msg);
	await redis.set(`xiaoyao:basic:${message_id}`, path.replace(/\.png|\.jpg/, '.mp4'), 10800); //三小时
	return true;
}
export async function Atlas_list(e) {
	const name = e.msg.replace(/#|井/g, "")
	const items = aliases('Atlas_list').get(name)
	if (!items) return false
	await utils.replyMake(e, [`当前选择【${name}】`, "请选择:\n" + items.join("\n")], 0)
	return true
}
