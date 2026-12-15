import YAML from 'yaml'
import fs from 'node:fs'
import {
	promisify
} from 'node:util'
import lodash from 'lodash'
import { emitLtuidBindingChanged } from './accountBindingEventBridge.js'
const plugin = "xiaoyao-cvs-plugin"
/**
 * 配置文件
 * 主要用于处理 stoken 账号数据
 */
const _path = process.cwd();
class GsCfg {
	constructor() {

	}
	/** 通用yaml读取*/
	getfileYaml(path, name) {
		this.cpCfg('config', 'config')
		return YAML.parse(
			fs.readFileSync(path + name + ".yaml", 'utf8')
		)
	}
	cpCfg (app, name) {
	  if (!fs.existsSync(`./plugins/${plugin}/config`)) {
	    fs.mkdirSync(`./plugins/${plugin}/config`)
	  }
	
	  let set = `./plugins/${plugin}/config/${name}.yaml`
	  if (!fs.existsSync(set)) {
	    fs.copyFileSync(`./plugins/${plugin}/defSet/${app}/${name}.yaml`, set)
	  }
	}
	async getMasterQQ() {
		const config = (await import(`file://${_path}/lib/config/config.js`)).default
		return config.masterQQ[0]
	}
	getLtuids(data = {}) {
		const result = new Set()
		for (const [key, item] of Object.entries(data || {})) {
			const nested = item?.sk && typeof item.sk === 'object' ? item.sk : {}
			const raw = typeof item === 'string' ? item : typeof item?.sk === 'string' ? item.sk : ''
			const rawStuid = raw.match(/(?:^|;\s*)(?:stuid|ltuid|ltuid_v2)=([^;]+)/)?.[1] || ''
			const stuid = item?.stuid || nested.stuid || rawStuid
			if (stuid && /^\d{4,12}$/.test(String(stuid))) result.add(String(stuid))
		}
		return result
	}
	/** 仅当 QQ 与 ltuid 的绑定集合真实变化时发出事件。 */
	notifyLtuidsChanged(userId, before, after, source = 'xiaoyao') {
		const oldSet = before instanceof Set ? before : this.getLtuids(before)
		const newSet = after instanceof Set ? after : this.getLtuids(after)
		const addedLtuids = [...newSet].filter(value => !oldSet.has(value))
		const removedLtuids = [...oldSet].filter(value => !newSet.has(value))
		return emitLtuidBindingChanged({ userId, addedLtuids, removedLtuids, source })
	}
	/** 读取用户绑定的ck */
	async getBingCk() {
		let ck = {}
		let ckQQ = {}
		let dir = './data/MysCookie/'
		let files = fs.readdirSync(dir).filter(file => file.endsWith('.yaml'))

		const readFile = promisify(fs.readFile)

		let promises = []

		files.forEach((v) => promises.push(readFile(`${dir}${v}`, 'utf8')))

		const res = await Promise.all(promises)

		res.forEach((v) => {
			let tmp = YAML.parse(v)
			lodash.forEach(tmp, (v, i) => {
				ck[String(i)] = v
				if (v.isMain && !ckQQ[String(v.qq)]) {
					ckQQ[String(v.qq)] = v
				}
			})
		})

		return {
			ck,
			ckQQ
		}
	}
	
	/** 读取所有用户绑定的ck */
	async getBingAllCk () {
	  let ck = {}
	  let ckQQ = {}
	  let qqCk={}
	  let dir = './data/MysCookie/'
	  let files = fs.readdirSync(dir).filter(file => file.endsWith('.yaml'))
	
	  const readFile = promisify(fs.readFile)
	
	  let promises = []
	
	  files.forEach((v) => promises.push(readFile(`${dir}${v}`, 'utf8')))
	
	  const res = await Promise.all(promises)
	
	  res.forEach((v) => {
	    let tmp = YAML.parse(v)
	    let qq
	    lodash.forEach(tmp, (item, uid) => {
	      qq = item.qq
	      ck[String(uid)] = item
		  if(!qqCk[String(item.qq)]) qqCk[String(item.qq)]=[]
		  qqCk[String(item.qq)].push(item)
	      if (item.isMain && !ckQQ[String(item.qq)]) {
	        ckQQ[String(item.qq)] = item
	      }
	    })
	    if (qq && !ckQQ[String(qq)]) {
	      ckQQ[String(qq)] = Object.values(tmp)[0]
	    }
	  })
	
	  return { ck, ckQQ,qqCk }
	}
	
	async getUserStoken(userId){
		try {
			const dir = `plugins/${plugin}/data/yaml`;
			const file = `${dir}/${userId}.yaml`;
			if (!fs.existsSync(file)) return {};
			return YAML.parse(fs.readFileSync(file, 'utf8')) || {};
		} catch (ex) {
			return {};
		}
	}

	/** 读取所有用户绑定的stoken */
	async getBingStoken() {
		let ck = []
		let ckQQ = {}
		let dir = `plugins/${plugin}/data/yaml/`
		if (!fs.existsSync(dir)) return ck
		let files = fs.readdirSync(dir).filter(file => file.endsWith('.yaml'))

		const readFile = promisify(fs.readFile)

		let promises = []

		files.forEach((v) => promises.push(readFile(`${dir}${v}`, 'utf8')))
		const res = await Promise.all(promises)
		res.forEach((v, index) => {
			let tmp = YAML.parse(v)
			ck.push(tmp)
		})
		return ck
	}
	getBingCkSingle(userId) {
		let file = `./data/MysCookie/${userId}.yaml`
		try {
			let ck = fs.readFileSync(file, 'utf-8')
			ck = YAML.parse(ck)
			return ck
		} catch (error) {
			return {}
		}
	}
	getBingCookie(userId) {
		let file = `./data/MysCookie/${userId}.yaml`
		try {
			let ck = fs.readFileSync(file, 'utf-8')
			ck = YAML.parse(ck)
			for (let item in ck) {
				let login_ticket;
				if (!ck[item].isMain) {
					continue;
				}
				login_ticket = ck[item]?.login_ticket
				ck = ck[item].ck
				return {
					ck,
					item,
					login_ticket
				};
			}
		} catch (error) {
			return {}
		}
	}
	syncGenshinStoken(userId, sourceFile) {
		let targetDir = './plugins/genshin/yaml'
		let targetFile = `${targetDir}/${userId}.yaml`
		if (!fs.existsSync(targetDir)) {
			fs.mkdirSync(targetDir, { recursive: true })
		}
		if (fs.existsSync(sourceFile)) {
			fs.copyFileSync(sourceFile, targetFile)
		} else if (fs.existsSync(targetFile)) {
			fs.unlinkSync(targetFile)
		}
	}
	saveBingStoken(userId, data) {
		// 绑定变化钩子只比较 stuid/ltuid 集合，不比较 Stoken、Ltoken、MID、
		// CK 或其他字段。刷新 CK / 自动刷新 CK 即使回写 Ltoken，也不会触发事件。
		const dir = `./plugins/${plugin}/data/yaml`;
		const file = `${dir}/${userId}.yaml`;
		fs.mkdirSync(dir, { recursive: true });
		let current = {};
		if (fs.existsSync(file)) {
			try { current = YAML.parse(fs.readFileSync(file, 'utf8')) || {}; }
			catch (error) { Bot.logger?.warn?.(`[SK保存] 原有 YAML 解析失败，将重建文件：${error.message}`); }
		}
		// 兼容旧版本直接保存单条 { uid, stuid, ... } 的格式。
		if (current?.uid && current?.stoken) {
			const legacy = current;
			current = { [String(legacy.uid)]: legacy };
		}
		const beforeLtuids = this.getLtuids(current);
		if (lodash.isEmpty(data)) {
			if (fs.existsSync(file)) fs.unlinkSync(file);
			this.syncGenshinStoken(userId, file);
			this.notifyLtuidsChanged(userId, beforeLtuids, new Set(), 'xiaoyao.saveBingStoken');
			return true;
		}
		const incoming = data?.uid && data?.stoken ? { [String(data.uid)]: data } : data;
		const merged = { ...current, ...incoming };
		fs.writeFileSync(file, YAML.stringify(merged), 'utf8');
		this.syncGenshinStoken(userId, file);
		this.notifyLtuidsChanged(userId, beforeLtuids, this.getLtuids(merged), 'xiaoyao.saveBingStoken');
		return true;
	}

}


export default new GsCfg()
