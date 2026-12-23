import YAML from 'yaml'
import fs from 'node:fs'
import { emitLtuidBindingChanged } from './accountBindingEventBridge.js'
import { isCnRecord } from './mys/utils.js'
const plugin = "xiaoyao-cvs-plugin"
/**
 * 配置文件
 * 主要用于处理 stoken 账号数据
 */
class GsCfg {
	/** 通用yaml读取*/
	getfileYaml(path, name) {
		return YAML.parse(
			fs.readFileSync(path + name + ".yaml", 'utf8')
		)
	}
	getLtuids(data = {}) {
		const result = new Set()
		for (const [key, item] of Object.entries(data || {})) {
			if (isCnRecord(item, key) && /^\d{4,12}$/.test(item.stuid)) result.add(String(item.stuid))
		}
		return result
	}
	/** 仅当 QQ 与 ltuid 的绑定集合真实变化时发出事件。 */
	notifyLtuidsChanged(userId, before, after, source = 'xiaoyao') {
		const addedLtuids = [...after].filter(value => !before.has(value))
		const removedLtuids = [...before].filter(value => !after.has(value))
		return emitLtuidBindingChanged({ userId, addedLtuids, removedLtuids, source })
	}
	getUserStoken(userId) {
		try {
			const dir = `plugins/${plugin}/data/yaml`;
			const file = `${dir}/${userId}.yaml`;
			if (!fs.existsSync(file)) return {};
			return YAML.parse(fs.readFileSync(file, 'utf8')) || {};
		} catch (ex) {
			return {};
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
		if (!data || typeof data !== 'object' || Array.isArray(data)) return false
		const entries = Object.entries(data)
		if (!entries.length || !entries.every(([key, record]) => isCnRecord(record, key))) return false

		const dir = `./plugins/${plugin}/data/yaml`
		const file = `${dir}/${userId}.yaml`
		const temp = `${file}.${process.pid}.tmp`
		let current = {}
		if (fs.existsSync(file)) {
			try {
				current = YAML.parse(fs.readFileSync(file, 'utf8'))
				if (!current || typeof current !== 'object' || Array.isArray(current) ||
					!Object.values(current).every(item => item && typeof item === 'object' && !Array.isArray(item))) {
					throw new Error('存档结构异常')
				}
			} catch {
				Bot.logger.warn('[SK保存] 原有 YAML 读取失败或结构异常，未覆盖存档。')
				return false
			}
		}

		// 只比较绑定集合，刷新 Ltoken 不会触发绑定变化事件。
		const beforeLtuids = this.getLtuids(current)
		const merged = { ...current, ...data }
		try {
			fs.mkdirSync(dir, { recursive: true })
			fs.writeFileSync(temp, YAML.stringify(merged), 'utf8')
			fs.renameSync(temp, file)
		} catch {
			Bot.logger.error('[SK保存] 写入失败，未替换原有 YAML。')
			return false
		} finally {
			if (fs.existsSync(temp)) fs.unlinkSync(temp)
		}
		this.syncGenshinStoken(userId, file);
		this.notifyLtuidsChanged(userId, beforeLtuids, this.getLtuids(merged), 'xiaoyao.saveBingStoken');
		return true;
	}

}


export default new GsCfg()
