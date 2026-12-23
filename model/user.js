import YAML from 'yaml'
import miHoYoApi from "../model/mys/mihoyoApi.js"
import fs from 'node:fs'
import utils from '../model/mys/utils.js';
import gsCfg from './gsCfg.js';
import { cancelText, showDeleteMenu } from './skDeleteMenu.js'

const _path = process.cwd();
const yamlDataUrl = `${_path}/plugins/xiaoyao-cvs-plugin/data/yaml`;

const gameNames = {
    hk4e_cn: "原神",
    hkrpg_cn: "星穹铁道",
    nap_cn: "绝区零",
    bh3_cn: "崩坏3",
    bh2_cn: "崩坏2",
    nxx_cn: "未定事件簿",
    hyg_cn: "星布谷地"
};

function accountLines(e, ids, records) {
    const games = new Map(ids.map(id => [id, new Set()]))
    for (const record of Object.values(records)) {
        const name = gameNames[record.game_biz]
        if (name) games.get(String(record.stuid)).add(name)
    }
    return ids.map((id, i) => {
        const label = e.isPrivate ? `通行证 ${id}` : `通行证尾号 ${id.slice(id.length > 4 ? -4 : -2)}`
        const roles = Object.values(gameNames).filter(name => games.get(id).has(name)).join('、') || '待查询角色'
        return `${i + 1}. ${label}（${roles}）`
    })
}

export default class user {
    constructor(e) {
        this.e = e;
        // ZZZ-Plugin 使用该目录定位当前 QQ 的 YAML 文件。
        this.stokenPath = './plugins/xiaoyao-cvs-plugin/data/yaml/';
    }

    async getData(type, data = {}, isck = true) {
        if (isck) {
            await this.getCookie(this.e)
        }
        this.miHoYoApi = new miHoYoApi(this.e);
        let res = await this.miHoYoApi.getData(type, data)
        return res
    }

    async getCkData(accountIds = new Set()) {
        // 按 game_biz 区分游戏；星铁与绝区零可能共用 prod_* region，不能用 region 前缀判断。
        const records = gsCfg.getUserStoken(this.e.user_id);
        const sumData = {};
        const counters = {};

        for (const [key, record] of Object.entries(records || {})) {
            if (!utils.isCnRecord(record, key)) continue;
            accountIds.add(String(record.stuid));
            const pending = record.pendingRoleQuery === true;
            const gameName = pending ? "米游社账号" : gameNames[record.game_biz];

            counters[gameName] = (counters[gameName] || 0) + 1;
            sumData[`${gameName}${counters[gameName]}`] = {
                [pending ? "通行证ID" : "游戏UID"]: key,
                "服务器": record.region_name || record.region || "未知"
            };
        }
        return sumData;
    }

    async docHelp() {
        return "【Stoken 帮助】\n请发送【#扫码登录】，扫码确认后自动绑定 SK 和 CK。请勿发送凭据文本。\n【#我的stoken】私聊查看当前账号\n【#删除sk】或【#删除stoken】删除 SK，只有一个通行证时直接删除，多个通行证时按提示在 60 秒内发送【#删除sk 序号】，其他回复视为取消\n【#刷新ck】更新登录状态";
    }

    async getCookie(e) {
        const user = e.user ?? e.runtime?.user
        const uid = user?.getUid?.('gs')
        const mysUser = typeof user?.getMysUser === 'function' ? user.getMysUser('gs') : user?.mysUser
        const cookie = mysUser?.ck
        this.e.uid = uid;
        this.e.cookie = cookie;
        return { cookie, uid }
    }

    getStoken(userId) {
        return utils.selectStoken(gsCfg.getUserStoken(userId), this.e.uid);
    }

    async saveScanResult(result) {
        const { stoken, ltoken, mid, cookie: ck } = result;
        const stuid = String(result.stuid || '');
        if (!stuid || !stoken || !ltoken || !mid || !ck) return false;


        const { default: GenshinMysApi } = await import(`file://${process.cwd()}/plugins/genshin/model/mys/mysApi.js`);
        const gameBizList = [
            { biz: 'bh3_cn', name: '崩坏3' },
            { biz: 'hk4e_cn', name: '原神' },
            { biz: 'hkrpg_cn', name: '崩坏星穹铁道' },
            { biz: 'nap_cn', name: '绝区零' },
            { biz: 'bh2_cn', name: '崩坏2' },
            { biz: 'nxx_cn', name: '未定事件簿' },
            { biz: 'hyg_cn', name: '星布谷地' },
        ];
        const roleMap = new Map();
        const queryErrors = [];
        for (const game of gameBizList) {
            try {
                const option = {
                    game: 'bbs',
                    device: this.e.deviceId || undefined,
                    deviceFp: this.e.deviceFp || undefined,
                    deviceProfile: this.e.deviceProfile || undefined,
                    log: false
                };
                const queryData = {
                    game_biz: game.biz,
                    deviceId: this.e.deviceId,
                    deviceFp: this.e.deviceFp,
                    deviceProfile: this.e.deviceProfile
                }; // Passport 登录期间始终使用同一份 Genshin 临时设备档案
                if (this.e.deviceId && this.e.deviceFp) {
                    queryData.headers = {
                        'x-rpc-device_id': this.e.deviceId,
                        'x-rpc-device_fp': this.e.deviceFp
                    };
                }
                const mysApi = new GenshinMysApi(stuid, ck, option, '', game.biz);
                const result = await mysApi.getData('UserGame', queryData);
                if (Number(result?.retcode) !== 0) {
                    queryErrors.push(`${game.biz}: ${Number.isInteger(result?.retcode) ? result.retcode : '接口无有效响应'}`);
                    continue;
                }
                const roles = Array.isArray(result?.data?.list) ? result.data.list : [];
                logger.mark(`[SK角色查询] ${game.biz} 返回 ${roles.length} 个角色`);
                for (const role of roles) {
                    if (!role?.game_uid) continue;
                    const uid = String(role.game_uid);
                    if (role.game_biz && role.game_biz !== game.biz) continue;
                    const record = {
                        stuid,
                        stoken,
                        ltoken,
                        mid,
                        uid,
                        userId: this.e.user_id,
                        type: 'mys',
                        region_name: role.region_name || game.name,
                        region: role.region || game.biz,
                        game_biz: game.biz
                    };
                    if (utils.isCnRecord(record, uid)) roleMap.set(uid, record);
                }
            } catch (error) {
                queryErrors.push(`${game.biz}: 请求异常`);
            }
        }

        if (queryErrors.length > 0 && roleMap.size > 0) {
            logger.warn(`[SK角色查询] 部分游戏业务查询异常：${queryErrors.slice(0, 8).join(' | ')}`);
        }
        const datalist = Object.fromEntries(roleMap.entries());
        if (Object.keys(datalist).length === 0) {
            // 即使暂时没有查询到角色，也保存账号级 SK，避免已成功扫码的 Stoken 丢失。
            // 后续 #刷新ck 可重新交换 Token；重新查询角色时再补齐 UID。
            datalist[stuid] = {
                stuid,
                stoken,
                ltoken,
                mid,
                uid: '',
                userId: this.e.user_id,
                type: 'mys',
                region_name: '尚未查询到游戏角色',
                region: 'cn_gf01',
                pendingRoleQuery: true
            };
            logger.warn(`[SK角色查询] 所有业务均未返回角色，尝试保存账号级 SK。${queryErrors.slice(0, 8).join(' | ')}`);
        }
        const saved = await gsCfg.saveBingStoken(this.e.user_id, datalist);
        if (!saved) {
            logger.error(`[SK保存] YAML 写入失败，QQ=${this.e.user_id}`);
            return false;
        }
        let msg = 'Stoken 绑定成功，可使用以下指令'
        msg += '\n【#更新抽卡记录】更新抽卡记录'
        msg += '\n【#刷新ck】刷新失效cookie'
        msg += '\n【#我的stoken】查看绑定信息'
        msg += '\n【#删除stoken】删除绑定信息'
        try {
            await this.e.reply(msg)
        } catch {
            logger.warn('[SK保存] 成功提示发送失败')
        }
        return true
    }

    async delSytk(path = yamlDataUrl, e, choice) {
        const file = `${path}/${e.user_id}.yaml`;

        let records;
        try {
            const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
            records = text.trim() ? YAML.parse(text) : {}
        } catch (error) {
            logger.error(`[SK删除] 读取 QQ ${e.user_id} 的 Stoken 文件失败，已中止删除`);
            await e.reply('Stoken 数据读取失败，未执行删除。');
            return true;
        }
        if (!records || typeof records !== 'object' || Array.isArray(records)) {
            await e.reply('Stoken 数据格式异常，未执行删除。');
            return true;
        }

        const entries = Object.entries(records)
        if (!entries.length) {
            await e.reply(choice ? cancelText : '您暂未绑定 SK。')
            return true
        }

        const beforeLtuids = gsCfg.getLtuids(records);
        if (entries.some(([key, row]) => !utils.isCnRecord(row, key) ||
            String(row.userId) !== String(e.user_id) || !beforeLtuids.has(String(row.stuid)))) {
            await e.reply('SK 存档存在异常记录，未执行删除。')
            return true
        }
        const ids = [...beforeLtuids].sort()

        // 多个通行证必须由本人选择，当前游戏及 UID 不参与决定。
        if (!choice && ids.length > 1) {
            await showDeleteMenu(e, ids, accountLines(e, ids, records))
            return true
        }
        // 提示发出后可能在其他会话里改过绑定。旧序号绝不回落到唯一剩余的账号。
        if (choice && (choice.ids.join() !== ids.join() || !beforeLtuids.has(choice.targetId))) {
            await e.reply(cancelText)
            return true
        }
        const targetId = choice ? choice.targetId : ids[0]

        // 同一通行证可能有多个游戏角色，或保留着扫码后的待查询记录。
        for (const [key, record] of entries) {
            if (String(record.stuid) === targetId) delete records[key]
        }

        const afterLtuids = gsCfg.getLtuids(records);
        if (Object.keys(records).length === 0) {
            fs.unlinkSync(file);
        } else {
            fs.writeFileSync(file, YAML.stringify(records), 'utf8');
        }

        // 先同步 genshin 的存档，再通知绑定变化。
        gsCfg.syncGenshinStoken(e.user_id, file);
        gsCfg.notifyLtuidsChanged(e.user_id, beforeLtuids, afterLtuids, 'xiaoyao.delSytk');

        await e.reply('已删除stoken');
        return true;
    }
}
