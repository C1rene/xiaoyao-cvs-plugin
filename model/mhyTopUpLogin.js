import User from "./user.js";
import utils from './mys/utils.js';

const POLL_INTERVAL_MS = 5000
const SCAN_POLLS = 12
const CONFIRM_POLLS = 6

export default class mysTopLogin {
    constructor(e) {
        this.e = e;
        this.user = new User(this.e);
    }
    async ensureLoginDevice() {
        const { default: DeviceManager } = await import(`file://${process.cwd()}/plugins/genshin/model/device/DeviceManager.js`);
        let record = this.e.deviceSessionId
            ? await DeviceManager.getLoginSession(this.e.deviceSessionId)
            : null;
        if (!record) {
            record = await DeviceManager.createLoginSession('', { game: 'bbs', server: 'cn_gf01', biz: 'hk4e_cn' });
            this.e.deviceSessionId = record.sessionId;
        }
        if (!record?.deviceId || !record?.deviceFp || !record?.profile) {
            throw new Error('Genshin 未能创建完整的临时设备档案');
        }
        this.device = record.deviceId;
        this.e.deviceId = record.deviceId;
        this.e.deviceFp = record.deviceFp;
        this.e.deviceProfile = record.profile;
        return record;
    }

    async qrCodeLogin() {
        await this.ensureLoginDevice();
        let res = await this.user.getData("qrCodeLogin", {
            deviceId: this.e.deviceId,
            deviceFp: this.e.deviceFp,
            deviceProfile: this.e.deviceProfile
        }, false)
        if (!res.data) {
            return false;
        }
        res.data["ticket"] = res.data["ticket"] || res?.data?.url.split("ticket=")[1]
        return res
    }
    async GetQrCode(ticket, onScanned) {
        let remaining = SCAN_POLLS
        let hasScanned = false
        let confirmed = false
        let res
        // Scanned 分支可能被 5 秒轮询间隔跳过；Confirmed 时仍需确保撤回回调执行。
        // 回调返回 false 或抛错时不标记完成，允许后续 Confirmed 分支再次尝试。
        let qrRecallNotified = false
        const notifyQrRecall = async () => {
            if (qrRecallNotified || typeof onScanned !== "function") return
            try {
                if (await onScanned()) qrRecallNotified = true
            } catch (error) {
                Bot.logger.warn(`[扫码登录] 二维码撤回回调执行失败: ${error?.message || error}`)
            }
        }
        while (remaining > 0) {
            remaining--
            await utils.sleepAsync(POLL_INTERVAL_MS)
            res = await this.user.getData("qrCodeQuery", { ticket }, false)
            if (res && Number(res.retcode) !== 0) {
                Bot.logger.warn(`[扫码登录] QR 状态查询失败 retcode=${Number(res.retcode)}`)
                await this.e.reply("扫码状态查询失败，请稍后重新扫码登录。", true)
                return false
            }
            const status = res?.data?.status
            if (status === "Scanned" && !hasScanned) {
                hasScanned = true
                remaining = CONFIRM_POLLS
                await notifyQrRecall()
                await this.e.reply("二维码已扫描，请确认登录", true)
            } else if (status === "Confirmed") {
                // 两次轮询之间可能已完成扫码和确认。
                await notifyQrRecall()
                confirmed = true
            } else {
                // 单次请求没有返回时仍允许下一轮查询。
                continue
            }
            Bot.logger.mark(JSON.stringify({ api: 'qrCodeQuery', status, retcode: res.retcode, tokenCount: res.data.tokens?.length || 0, hasUserInfo: Boolean(res.data.user_info) }))
            if (confirmed) break
        }
        if (!confirmed) {
            const message = !res?.data?.status
                ? "未能获取扫码状态，请稍后重新扫码登录。"
                : hasScanned ? "登录确认超时，请重新扫码登录。" : "等待扫码超时，请重新扫码登录。"
            await this.e.reply(message, true)
            return false
        }
        if (!res?.data?.user_info || !Array.isArray(res?.data?.tokens) || res.data.tokens.length === 0) {
            await this.e.reply("stoken获取不完整请重新扫码", true)
            return false
        }
        const uid = res.data.user_info.aid || res.data.user_info.uid || res.data.user_info.account_id
        const mid = res.data.user_info.mid
        let token = (res.data.tokens.find(i => i.name === "stoken" || i.name === "stoken_v2") || res.data.tokens[0])?.token
         if (!(uid && token && mid)) {
            await this.e.reply("stoken获取不完整请重新扫码", true);
            return false
        }
        // 采用 Genshin 的 Passport exchange 流程：type=2 获取 Ltoken，type=4 获取 Cookie Token。
        // 两次请求均使用当前扫码会话的同一设备身份。
        const [LtokenData, UserData] = await Promise.all([
            this.user.getData('exchange', { token, type: 2, mid }, false),
            this.user.getData('exchange', { token, type: 4, mid }, false)
        ])
        const ltoken = LtokenData?.data?.token?.token || LtokenData?.data?.ltoken
        const cookieToken = UserData?.data?.token?.token || UserData?.data?.cookie_token
        if (!cookieToken) {
            await this.e.reply(`获取Cookie Token失败：${UserData?.message || UserData?.retcode || '接口未返回有效 Token'}，请稍后重新扫码登录。`, true)
            return false
        }
        if (!ltoken) {
            await this.e.reply(`获取Ltoken失败：${LtokenData?.message || LtokenData?.retcode || '接口未返回有效 Token'}`, true)
            return false
        }

        return {
            cookie: utils.buildV2Cookie({ ltuid: uid, ltoken, cookieToken, mid }),
            ltoken,
            cookieToken,
            stuid: uid,
            mid,
            deviceId: this.device,
            deviceFp: this.e.deviceFp,
            deviceProfile: this.e.deviceProfile,
            deviceSessionId: this.e.deviceSessionId,
            stoken: token
        }
    }
}
