import utils from './utils.js';
import md5 from 'md5';
import _ from 'lodash';
import gsCfg from '../gsCfg.js'
import fetch from "node-fetch"
import mys from "./mysTool.js"
import crypto from "crypto";
const LIFECYCLE_ID = crypto.randomBytes(5).toString("hex");
const _path = process.cwd();

export default class miHoYoApi {
	constructor(e) {
		if (e) {
			this.e = e
			this.cookie = e.cookie
		// 设备身份只能来自 Genshin DeviceManager；此处不生成随机 ID、不使用固定 FP。
		this.deviceProfile = e.deviceProfile || null;
		this.deviceId = e.deviceId || this.deviceProfile?.deviceId || '';
		this.deviceFp = e.deviceFp || this.deviceProfile?.deviceFp || '';
		this.deviceName = this.deviceProfile?.deviceName || e.deviceName || '';

			this.userId = String(e.user_id)
			const data = this.getStoken(this.e.user_id);
			if (data.stoken) {
				this.cookies = `stuid=${data.stuid};stoken=${data.stoken};mid=${data.mid};`;
				this.e.cookies = this.cookies
			}
		}
	}

	static ckRefreshTasks = new Map();

	async ensureDeviceInfo(data = {}) {
		const { default: DeviceManager } = await import(`file://${_path}/plugins/genshin/model/device/DeviceManager.js`);
		const sessionId = this.e?.deviceSessionId;
		const sessionRecord = sessionId ? await DeviceManager.getLoginSession(sessionId) : null;
		if (sessionId && !sessionRecord) throw new Error('Genshin 临时设备登录会话不存在或已过期');
		const ltuid = await DeviceManager.getLtuid(data?.cookies, true) || await DeviceManager.getLtuid(this.cookie) || await DeviceManager.getLtuid(this.e?.cookie) || await DeviceManager.getLtuid(this.e?.cookies) || String(this.e?.stuid || '');
		const candidateCookie = this.cookie || this.e?.cookie || '';
		const candidateCookieLtuid = await DeviceManager.getLtuid(candidateCookie);
		const accountCookie = candidateCookieLtuid === String(ltuid) ? candidateCookie : '';

		// 仅当设备档案确实属于当前 ltuid，或当前请求仍处于同一个临时登录会话时，才复用事件对象中的缓存。
		const profileMatchesSession = sessionId && this.deviceProfile?.profileId === sessionRecord?.profile?.profileId;
		if (this.deviceProfile?.deviceId && this.deviceProfile?.deviceFp && sessionId && profileMatchesSession) {
			this.deviceId = this.deviceProfile.deviceId;
			this.deviceFp = this.deviceProfile.deviceFp;
			this.deviceName = this.deviceProfile.deviceName || this.deviceName;
			this.e.deviceId = this.deviceId;
			this.e.deviceFp = this.deviceFp;
			this.e.deviceProfile = this.deviceProfile;
			return { deviceId: this.deviceId, deviceFp: this.deviceFp, profile: this.deviceProfile };
		}

		let record = null;
		if (sessionId) {
			record = sessionRecord;
		} else if (ltuid && /^\d{4,12}$/.test(ltuid)) {
			record = await DeviceManager.getForAccount(ltuid, accountCookie, {
				game: 'bbs', uid: this.e?.uid || ltuid,
				server: 'cn_gf01', biz: 'hk4e_cn'
			});
		} else {
			record = await DeviceManager.createLoginSession('', { game: 'bbs', server: 'cn_gf01', biz: 'hk4e_cn' });
			this.e.deviceSessionId = record.sessionId;
		}
		if (!record?.deviceId || !record?.deviceFp || !record?.profile) {
			throw new Error('Genshin DeviceManager 未返回完整设备档案');
		}
		this.deviceProfile = record.profile;
		this.deviceId = record.deviceId;
		this.deviceFp = record.deviceFp;
		this.deviceName = record.profile.deviceName || '';
		this.e.deviceId = this.deviceId;
		this.e.deviceFp = this.deviceFp;
		this.e.deviceProfile = this.deviceProfile;
		this.e.deviceProfileLtuid = record.ltuid || record.profile.ltuid || '';
		return record;
	}

	async getData(type, data = {}, refreshed = false) {
		try {
			await this.ensureDeviceInfo(data);
		} catch (error) {
			logger.error(`[Xiaoyao][DeviceManager][${type}] 获取设备档案失败`);
			return false;
		}

		const request = this.getUrl(type, data)
		if (!request) return false
		const { url, headers, body } = request
		const param = { headers, signal: AbortSignal.timeout(10000), method: 'post', body }
		let response = {}
		try {
			response = await fetch(url, param)
		} catch (error) {
			logger.error(`[米游社接口][${type}] 网络请求失败`)
			return false
		}
		if (!response.ok) {
			Bot.logger.error(`[接口][${type}][${this.e.uid}] ${response.status}`)
			return false
		}

		let res
		try {
			const text = await response.text()
			res = JSON.parse(text.startsWith('(') ? text.replace(/\(|\)/g, '') : text)
		} catch {
			Bot.logger.error(`[米游社接口][${type}] 响应解析失败`)
			return false
		}
		if (!res) {
			Bot.logger.mark('mys接口没有返回')
			return false
		}
		if (res.retcode !== 0) {
			Bot.logger.debug(`[米游社接口][${type}] retcode=${Number(res.retcode)}`)
			// 小遥自有 API 请求补充 CK 自动刷新；交换接口本身不递归刷新。
			const refreshable = !refreshed && !/exchange|getLtoken|bbsGetCookie|qrCode/i.test(type)
			const loginExpired = [-1, -100, 1001, 10001, 10103].includes(Number(res.retcode)) && /(登录|login|cookie|凭证|失效)/i.test(String(res.message || ''))
			if (refreshable && loginExpired) {
				const newCk = await this.refreshCookieFromStoken()
				if (newCk) {
					this.cookie = newCk
					this.e.cookie = newCk
					return await this.getData(type, data, true)
				}
			}
		}
		// 保留当前调用方读取的 Cookie Token 和 Ltoken 字段。
		if (type === 'bbsGetCookie' && res?.data?.token?.token) res.data.cookie_token = res.data.token.token
		if (type === 'getLtoken' && res?.data?.token?.token && !res.data.ltoken) {
			res.data.ltoken = res.data.token.token
		}
		return res
	}
	getUrl(type, data = {}) {
		let url, types, payload
		switch (type) {
			case 'bbsGetCookie':
			case 'getLtoken':
			case 'exchange': {
				const params = type === 'exchange' ? null : new URLSearchParams(data.cookies || '')
				const token = params ? params.get('stoken') : data.token
				const mid = params ? params.get('mid') : data.mid
				const target = type === 'bbsGetCookie' ? 4 : type === 'getLtoken' ? 2 : data.type
				url = `${mys.pass_api}/account/ma-cn-session/app/exchange`
				types = 'exchange'
				payload = { src_token: { token, token_type: 1 }, mid, dst_token_type: target }
				break
			}
			case 'authKey':
				url = `${mys.web_api}/binding/api/genAuthKey`
				types = 'authKey'
				payload = {
					auth_appid: data.auth_appid ?? 'webview_gacha',
					game_biz: 'hk4e_cn',
					game_uid: Number(data.game_uid ?? this.e.uid),
					region: utils.getServer(this.e.uid)
				}
				break
			case 'qrCodeLogin':
				url = `${mys.pass_api}/account/ma-cn-passport/app/createQRLogin`
				types = 'pass'
				payload = {}
				break
			case 'qrCodeQuery':
				url = `${mys.pass_api}/account/ma-cn-passport/app/queryQRLoginStatus`
				types = 'pass'
				payload = { ticket: data.ticket }
				break
			default:
				return false
		}
		const body = JSON.stringify(payload)
		const headers = this.getHeaders(types, body)
		const profile = data?.deviceProfile || this.deviceProfile
		if (profile) {
			const osVersion = profile.androidVersion || '13'
			const modelName = profile.deviceModel || 'Android'
			const brand = profile.brand || profile.deviceFingerprint?.split('/')[0] || 'Android'
			headers['x-rpc-device_id'] = data?.deviceId || profile.deviceId
			headers['x-rpc-device_fp'] = data?.deviceFp || profile.deviceFp
			headers['x-rpc-device_name'] = profile.deviceName || `${brand} ${modelName}`
			headers['x-rpc-device_model'] = modelName
			headers['x-rpc-sys_version'] = osVersion
		}
		return {
			url,
			headers,
			body
		}
	}

	getHeaders(type, body) {
		let header = {};
		switch (type) {
			case "authKey":
				header = {
					'x-rpc-app_version': mys.APP_VERSION,
					'User-Agent': 'okhttp/4.8.0',
					'x-rpc-client_type': '5',
					Referer: 'https://app.mihoyo.com',
					Origin: 'https://webstatic.mihoyo.com',
					Cookie: this.cookies,
					DS: this.getDs(mys.saltWeb),
					'x-rpc-sys_version': '12',
					'x-rpc-channel': 'mihoyo',
					'x-rpc-device_id': this.deviceId,
					'x-rpc-device_fp': this.deviceFp,
					'x-rpc-device_name': this.deviceName,
					'x-rpc-device_model': this.deviceProfile?.deviceModel || 'Android',
					Host: 'api-takumi.mihoyo.com'
				}
				break;
			case "exchange":
				header = {
					'x-rpc-device_id': this.deviceId,
					'x-rpc-device_fp': this.deviceFp,
					'x-rpc-device_name': this.deviceName,
					'x-rpc-device_model': this.deviceProfile?.deviceModel || this.deviceName,
					'x-rpc-app_id': 'bll8iq97cem8',
					'x-rpc-app_version': mys.mhyVersion,
					'x-rpc-client_type': '2',
					'x-rpc-game_biz': 'bbs_cn',
					'x-rpc-sys_version': this.deviceProfile?.androidVersion || '13',
					'Content-Type': 'application/json',
					'DS': this.getDs2('', body, mys.passSalt),
					'x-rpc-sdk_version': mys.passVersion,
					'x-rpc-account_version': mys.passVersion,
					'x-rpc-lifecycle_id': LIFECYCLE_ID,
					'User-Agent': 'okhttp/4.9.3',
					'Accept-Encoding': 'gzip, deflate, br'
				}
				break;
			case "pass":
				header = {
					'x-rpc-device_id': this.deviceId,
					'x-rpc-app_id': "bll8iq97cem8",
					'x-rpc-device_name': this.deviceName,
					"x-rpc-device_fp": this.deviceFp,
					"x-rpc-device_model": this.deviceProfile?.deviceModel || this.deviceName,
					'x-rpc-app_version': mys.APP_VERSION,
					'x-rpc-game_biz': 'bbs_cn',
					"x-rpc-sys_version": this.deviceProfile?.androidVersion || '13',
					"Content-Type": "application/json;",
					"x-rpc-client_type": "2",
					"DS": this.getDs2('', body, mys.passSalt),
					"x-rpc-sdk_version": '1.3.1.2',
					"User-Agent": "okhttp/4.8.0",
					"Connection": 'Keep-Alive',
					"Accept-Encoding": "gzip, deflate, br",
					"x-rpc-channel": "appstore",
					Cookie: this.cookies,
				}
				break;
			default:
				header = {}
				break;
		}
		return header;
	}
	async refreshCookieFromStoken() {
		const stuid = utils.getV2AccountId(this.cookie || this.e?.cookie)
		if (!stuid) return false
		if (miHoYoApi.ckRefreshTasks.has(stuid)) return await miHoYoApi.ckRefreshTasks.get(stuid)
		const task = (async () => {
			try {
				const records = gsCfg.getUserStoken(this.userId)
				const matches = Object.entries(records).filter(([key, v]) => utils.isCnRecord(v, key) && String(v.stuid) === stuid)
				const sk = matches[0]?.[1]
				if (!sk) return false
				const params = `uid=${encodeURIComponent(stuid)}&stoken=${encodeURIComponent(sk.stoken)}&mid=${encodeURIComponent(sk.mid)}`
				const [ltokenRes, cookieRes] = await Promise.all([
					this.getData('getLtoken', { cookies: params }, true),
					this.getData('bbsGetCookie', { cookies: params }, true)
				])
				const ltoken = ltokenRes?.data?.ltoken || ltokenRes?.data?.token?.token
				const cookieToken = cookieRes?.data?.cookie_token || cookieRes?.data?.token?.token
				if (!ltoken || !cookieToken) return false
				const updated = {}
				for (const [key, record] of matches) {
					record.ltoken = ltoken
					updated[key] = record
				}
				if (!gsCfg.saveBingStoken(this.userId, updated)) return false
				const ck = utils.buildV2Cookie({ ltuid: stuid, ltoken, cookieToken, mid: sk.mid })
				try {
					const userModule = await import(`file://${_path}/plugins/genshin/model/user.js`)
					const bindEvent = {
						...(this.e || {}),
						user_id: this.userId,
						ck,
						msg: ck,
						raw_message: ck,
						AutoupCookie: true,
						logFnc: '[CK自动刷新]'
					}
					const saved = await new userModule.default(bindEvent).bing()
					if (!saved) {
						logger.warn(`[CK自动刷新] Genshin User.bing 校验或保存失败 stuid:${stuid}`)
						return false
					}
				} catch (error) {
					logger.warn(`[CK自动刷新] Genshin User.bing 更新失败`)
					return false
				}
				return ck
			} catch (error) {
				logger.error(`[CK自动刷新] 刷新失败`)
				return false
			}
		})()
		miHoYoApi.ckRefreshTasks.set(stuid, task)
		try { return await task } finally { miHoYoApi.ckRefreshTasks.delete(stuid) }
	}

	getStoken(userId) {
		return utils.selectStoken(gsCfg.getUserStoken(userId), this.e.uid)
	}
	getDs2(q = "", b, salt) {
		let i = Math.floor(Date.now() / 1000)
		let r = _.random(100001, 200000)
		let add = `&b=${b}&q=${q}`
		let c = md5("salt=" + salt + "&t=" + i + "&r=" + r + add)
		return `${i},${r},${c}`
	}

	getDs(salt = mys.saltWeb) {
		const randomStr = utils.randomString(6);
		const timestamp = Math.floor(Date.now() / 1000)
		let sign = md5(`salt=${salt}&t=${timestamp}&r=${randomStr}`);
		return `${timestamp},${randomStr},${sign}`
	}
}
