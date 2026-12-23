// 一次选择只属于发起它的机器人、用户和会话。只保存通行证列表和提示消息标识。
const menus = new Map()
const seconds = 60
export const cancelText = '已取消删除 sk'

function sessionKey(e) {
    const bot = e.self_id ?? e.bot?.uin
    if (!bot || !e.user_id) return
    const group = e.isGroup || e.message_type === 'group'
    const priv = e.isPrivate || e.message_type === 'private'
    if (group && !priv && e.group_id) return JSON.stringify([String(bot), String(e.user_id), 'group', String(e.group_id)])
    if (priv && !group && !e.group_id) return JSON.stringify([String(bot), String(e.user_id), 'private'])
    if (e.isGuild && e.guild_id && e.channel_id) {
        return JSON.stringify([String(bot), String(e.user_id), 'guild', String(e.guild_id), String(e.channel_id)])
    }
}

export function currentDeleteMenu(e) {
    if (menus.size && e) return menus.get(sessionKey(e))
}

function close(menu) {
    if (menus.get(menu.key) !== menu) return false
    menus.delete(menu.key)
    clearTimeout(menu.timer)
    return true
}

function messageId(value) {
    if (value && typeof value === 'object') {
        value = value.message_id ?? value.messageId ?? value.id ?? value.data?.message_id
    }
    return ['number', 'string', 'bigint'].includes(typeof value) ? String(value) : ''
}

export async function showDeleteMenu(e, ids, lines) {
    const key = sessionKey(e)
    const previous = menus.get(key)
    if (!key || previous) {
        if (previous) close(previous)
        await e.reply(cancelText)
        return
    }
    const menu = { key, ids }
    menus.set(key, menu)
    try {
        const sent = await e.reply([
            '已绑定多个米游社通行证，请选择要删除的账号。',
            ...lines,
            `请在 ${seconds} 秒内发送【#删除sk 序号】，例如【#删除sk 1】，否则视为取消`
        ].join('\n'))
        if (!sent || menus.get(key) !== menu) {
            close(menu)
            return
        }
        menu.prompt = messageId(sent)
        menu.expires = Date.now() + seconds * 1000
        menu.timer = setTimeout(async () => {
            if (!close(menu)) return
            try {
                await e.reply(cancelText)
            } catch {
                logger.warn('[SK删除] 发送超时取消提示失败')
            }
        }, seconds * 1000)
        menu.timer.unref?.()
    } catch (error) {
        close(menu)
        throw error
    }
}

// 直接校验消息段。框架提取的 e.msg 不包含 @、引用、图片等信息。
function selectedId(e, menu) {
    const bot = String(e.self_id ?? e.bot?.uin)
    const isBot = id => String(id) === bot
    const isPrompt = id => menu.prompt && messageId(id) === menu.prompt
    const source = e.source
    if (source) {
        if (!isPrompt(source)) return
        if (source.user_id != null && !isBot(source.user_id)) return
        if (source.sender?.user_id != null && !isBot(source.sender.user_id)) return
        if (source.group_id && String(source.group_id) !== String(e.group_id)) return
    }
    if (e.reply_id != null && !isPrompt(e.reply_id)) return
    const targets = Array.isArray(e.at) ? e.at : e.at == null ? [] : [e.at]
    if (targets.length > 1 || targets.some(id => !isBot(id))) return
    if (e.img?.length || e.file || e.record || e.video) return

    let text = ''
    let at = false
    let quote = false
    if (Array.isArray(e.message) && e.message.length) {
        for (const part of e.message) {
            const data = part?.data ?? part
            if (part?.type === 'text' && typeof data.text === 'string') {
                text += data.text
            } else if (part?.type === 'at' && !at && isBot(data.qq ?? data.id)) {
                at = true
            } else if (part?.type === 'reply' && !quote && isPrompt(data)) {
                if (data.qq != null && !isBot(data.qq)) return
                quote = true
            } else {
                return
            }
        }
    } else {
        text = e.raw_message || (typeof e.message === 'string' && e.message) || e.msg || ''
    }
    const match = /^[#＃]\s*删\s*除\s*s\s*k\s*([1-9]\d*)$/i.exec(text.trim())
    if (match) return menu.ids[Number(match[1]) - 1]
}

export function takeDeleteChoice(e, menu) {
    // 先消费本次选择，再处理消息，防止连续回复重复执行或误删剩余账号。
    if (currentDeleteMenu(e) !== menu || !close(menu) || !menu.expires || Date.now() >= menu.expires) return
    const targetId = selectedId(e, menu)
    if (targetId) return { targetId, ids: menu.ids }
}
