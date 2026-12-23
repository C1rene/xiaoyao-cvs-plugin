import { randomUUID } from 'node:crypto'
import mys from "../model/mhyTopUpLogin.js"
import Common from "../components/Common.js";
import User from "../model/user.js"
import {
	Cfg,
} from "../components/index.js";
export const rule = {
	qrCodeLogin: {
		reg: `^(?:[#*%])?(?:原神|星铁|绝区零|星布|因缘)?(扫码|二维码|辅助)(登录|绑定|登陆)$`
	}
}

const LOGIN_TTL_SECONDS = 300
// 旧任务超时后，只有仍持有标记的任务才能删除它。
const RELEASE_LOGIN = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
end
return 0`

export async function qrCodeLogin(e, { render }) {
	let power = Cfg.get("mhy.qrcode")
	if (power === 3) {
		return false;
	} else {
		if (power == 2 && !e.isPrivate) {
			return false;
		}
		if (power == 1 && !e.isGroup) {
			return false;
		}
	}
	const key = `xiaoyao:GetQrCode:${e.user_id}`
	const owner = randomUUID()
	let acquired
	try {
		acquired = await redis.set(key, owner, { NX: true, EX: LOGIN_TTL_SECONDS })
	} catch {
		Bot.logger.error('[扫码登录] 无法设置登录标记')
		await e.reply('暂时无法开始扫码登录，请稍后重试。')
		return true
	}
	if (!acquired) {
		await e.reply([segment.at(e.user_id), '扫码登录进行中，请勿重复触发指令'])
		return true
	}
	try {
		return await runLogin(e, render)
	} finally {
		try {
			await redis.eval(RELEASE_LOGIN, { keys: [key], arguments: [owner] })
		} catch {
			Bot.logger.warn('[扫码登录] 释放登录标记失败，等待 Redis 自动过期')
		}
	}
}

async function runLogin(e, render) {
	const Mys = new mys(e)
	let res = await Mys.qrCodeLogin()
	if (!res?.data) return false
	const sendMsg = [segment.at(e.user_id), '\n']
	await Common.render('qrCode/index', { url: res.data.url }, {
		e: { reply: msg => sendMsg.push(msg) },
		render,
		scale: 1.2
	})
	const r = await e.reply(sendMsg)
	let qrRecalled = false
	let qrRecallPromise = null
	const recallQrMessage = async () => {
		if (qrRecalled) return true
		if (!r?.message_id) return false
		// 合并定时器、Scanned 和 Confirmed 可能同时触发的撤回请求。
		if (qrRecallPromise) return qrRecallPromise
		qrRecallPromise = (async () => {
			try {
				if (e?.group?.recallMsg) {
					await e.group.recallMsg(r.message_id)
				} else if (e?.friend?.recallMsg) {
					await e.friend.recallMsg(r.message_id)
				} else {
					return false
				}
				qrRecalled = true
				return true
			} catch (err) {
				Bot.logger.debug(`[扫码登录] 二维码消息撤回失败`)
				return false
			}
		})()
		try {
			return await qrRecallPromise
		} finally {
			qrRecallPromise = null
		}
	}
	const qrRecallTimer = setTimeout(() => recallQrMessage(), 45 * 1000) // 最迟45秒自动撤回
	res = await Mys.GetQrCode(res.data.ticket, async () => {
		const recalled = await recallQrMessage()
		if (recalled) clearTimeout(qrRecallTimer)
		return recalled
	})
	if (!res) return true;
	await bindSkCK(e, res)
	return true;
}

async function bindSkCK(e, res) {
	e.deviceId = res?.deviceId || e.deviceId
	e.deviceFp = res?.deviceFp || e.deviceFp
	e.deviceProfile = res?.deviceProfile || e.deviceProfile
	e.deviceSessionId = res?.deviceSessionId || e.deviceSessionId
	// 仅消费确认后的扫码结果，凭据不再拼入聊天消息。
	let skBound = false
	try {
		skBound = await new User(e).saveScanResult(res)
	} catch (error) {
		Bot.logger.error('[扫码登录][SK绑定] 保存失败，请检查存档和目录权限')
	}
	if (!skBound) {
		await e.reply('扫码登录未完成，Stoken 保存失败，请稍后重新扫码。')
		return false
	}
	e.ck = res.cookie
	const userck = (await import(`file://${process.cwd()}/plugins/genshin/model/user.js`)).default
	const ckBound = await (new userck(e)).bing()
	// 登录成功后由 Genshin 将临时设备档案整体归档并覆盖目标 ltuid 的旧档案。
	const stuid = String(res.stuid)
	try {
		if (ckBound && stuid && e.deviceSessionId) {
			const { default: DeviceManager } = await import(`file://${process.cwd()}/plugins/genshin/model/device/DeviceManager.js`)
			await DeviceManager.completeLoginSession(e.deviceSessionId, stuid, e.ck, {
				game: 'bbs', uid: stuid,
				server: 'cn_gf01', biz: 'hk4e_cn'
			})
			e.deviceProfileLtuid = stuid
			e.deviceSessionId = ''
			Bot.logger.mark(`[扫码设备] 临时设备档案已归档到 ltuid:${stuid}`)
		}
	} catch (error) {
		Bot.logger.error(`[扫码设备] 临时设备档案归档失败，尝试由 Genshin 为账号初始化正式档案`)
		try {
			if (stuid && e.ck) {
				const { default: DeviceManager } = await import(`file://${process.cwd()}/plugins/genshin/model/device/DeviceManager.js`)
				await DeviceManager.getForAccount(stuid, e.ck, {
					game: 'bbs', uid: stuid,
					server: 'cn_gf01', biz: 'hk4e_cn'
				})
				e.deviceSessionId = ''
			}
		} catch (fallbackError) {
			Bot.logger.error(`[扫码设备] 正式设备档案初始化也失败`)
		}
	}
}
