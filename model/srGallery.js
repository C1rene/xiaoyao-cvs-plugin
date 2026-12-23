import { Data } from "../components/index.js";
import { createAtlasCache } from '../components/AtlasCache.js'
import lodash from 'lodash';
import Common from "../components/Common.js";

const pathPlus = process.cwd() + '/plugins/xiaoyao-cvs-plugin/resources/sr/'
const cached = createAtlasCache()

function load(file, prepare = value => value) {
    return cached(pathPlus + file, () => prepare(Data.readJSON(pathPlus, file)))
}

function roleIndex() {
    return load('character/data.json', rows => {
        const roles = new Map()
        for (const role of Object.values(rows)) {
            if (!role?.name || !Array.isArray(role.names)) continue
            for (const name of [role.name, ...role.names]) roles.set(name, role)
        }
        return roles
    })
}

function weaponIndex() {
    return load('weapon/data.json', rows => {
        const byName = new Map()
        const byOwner = new Map()
        function add(index, key, item) {
            if (!index.has(key)) index.set(key, [])
            index.get(key).push(item)
        }
        for (const item of Object.values(rows)) {
            if (!item?.name || !Array.isArray(item.names) || !Array.isArray(item.suitRole) || !Array.isArray(item.belongRole)) continue
            for (const key of new Set([item.name, ...item.names, ...item.suitRole])) add(byName, key, item)
            for (const owner of [].concat(item.belongRole)) add(byOwner, owner, item)
        }
        return { byName, byOwner }
    })
}

// 每次查询独立汇总，避免把累计数量、强化数据写回缓存。
function materials(groups, items, initial = [], skipCredits = false) {
    const totals = new Map(initial.map(item => [String(item.id), item]))
    for (const group of groups) {
        for (const part of group) {
            const id = String(part.id)
            if (skipCredits && id === '2') continue
            const existing = totals.get(id)
            if (existing) existing.num += part.num
            else totals.set(id, { ...items[id], ...part })
        }
    }
    return [...totals.values()]
}

export async function AtlasAlias(e, {render}) {
    const start = Date.now()
    const roles = roleIndex()
    const result = await GetRoleData(e, roles) || await GetWeaPonData(e, roles)
    if (result?.error) {
        await e.reply(result.error)
        return true
    }
    if (!result?.url) return false
    return sendMsg(e, {render}, result.data, result.url, start)
}

export async function sendMsg(e, {render}, data, url, start = Date.now()) {
    const prepared = Date.now()
    let rendered
    await Common.render(url, { ...data }, {
        e,
        render: async (...args) => {
            const image = await render(...args)
            rendered = Date.now()
            return image
        },
        scale: 1.4
    })
    if (rendered) {
        globalThis.logger?.debug?.(`[星铁图鉴][${url}] 数据 ${prepared - start}ms，渲染 ${rendered - prepared}ms，发送 ${Date.now() - rendered}ms`)
    }
    return true
}

export async function GetRoleData(e, roles = roleIndex()) {
    let name = e.msg.replace(/\*|#|星铁|星穹铁道|图鉴/g, '')

    let roleName = roles.get(name)?.name
    if(!roleName){
        return false
    }
    if(/开拓者/.test(name)){
        // roleName = "开拓者 (火)"
        await e.reply("开拓者图鉴暂不支持查询")
        return false
    }
    const data = lodash.cloneDeep(load(`character/${roleName}/data.json`))
    const items = load('items/data.json')
    if (!data?.baseAttr || !data.growAttr || !data.skill_tree || !data.skillsData ||
        !Array.isArray(data.materials) || !items['213'] || !items['2']) {
        return { error: '星铁角色图鉴资源不完整，请检查角色和材料数据。' }
    }

    let baseAttr=[{key:'sp',name:'能量',num:data.sp}]
    let baseObj={
        atk:'攻击力',
        hp:'生命值',
        def: "防御力",
        speed: "速度",
        cpct: "暴击率",
        cdmg: "暴击伤害",
        aggro: "嘲讽"
    }
    for (const item of Object.keys(data.baseAttr)) {
        baseAttr.push({
            key:item,
            name:baseObj[item],
            num: parseInt(data.baseAttr[item])
        })
    }
    let growObj={
        atk:'攻击',
        hp:'生命',
        def: "防御",
        speed: "速度",
        cpct: "暴击率",
        cdmg: "暴击伤害",
        aggro: "嘲讽",
        effect:"效果命中",
        damage:"伤害",
        resist:"效果抵抗",
        break: "击破强化",
        pleasure: "欢愉度"
    }
    let growAttr=[]
    for (const item of Object.keys(data.growAttr)) {
        growAttr.push({
            name:growObj[item]+"强化",
            key:item,
            num: parseInt(lodash.sum(data.growAttr[item]))+"%"
        })
    }
    const newMaterial = materials(data.materials, items, [
        { ...items['213'], num: 294 },
        { ...items['2'], num: data.rarity == 5 ? 89600 : 834400 }
    ], true)
    const levels = Object.values(data.skill_tree).flatMap(skill =>
        Object.values(skill.levels).map(level => level.materials))
    data.skillMaterial = materials(levels, items)

    for (const [i,item] of Object.entries(data.skillsData)) {
        let newAttributeBuff=[]
        if(item?.AttributeBuff&&item.AttributeBuff.length>0){
            for (const item1 of item.AttributeBuff) {
                let text = item1.replace(/:|：/,":").split(':')
                newAttributeBuff.push({
                    key:text[0],
                    isType:text[0].includes('额外')?"extra":"attribute",
                    value:text[1]
                })
            }
        }

        data.skillsData[i].newAttributeBuff=newAttributeBuff
    }
    data.materials = newMaterial
    data.baseAttr=baseAttr
    data.growAttr=growAttr
    return {data,url: 'sr/character/index'}
}


export async function GetWeaPonData(e, roles = roleIndex()) {
    const name = e.msg.replace(/\*|#|星铁|(四|4)星|(五|5)星|星穹铁道|图鉴|专武/g, '')
    const { byName, byOwner } = weaponIndex()
    const role = roles.get(name)
    const roleList = role ? byOwner.get(role.name) : byName.get(name)
    if (!roleList?.length) return false
    let roleData
    let isUp4 = /4|四/.test(e.msg)
    let isUp5 = /5|五/.test(e.msg)
    roleData = roleList[0]
    for (const role of roleList) {
        if (isUp4 && role.star == 4) {
            roleData = role
        } else if (isUp5 && role.star == 5) {
            roleData = role
        } else if (!isUp4 && !isUp5 && roleData.star < role.star) {
            roleData = role
        }
    }
    roleData = lodash.cloneDeep(roleData)
    const items = load('items/data.json')
    if (!roleData.fullValues || !Array.isArray(roleData.material) || !items['2']) {
        return { error: '星铁光锥图鉴资源不完整，请检查光锥和材料数据。' }
    }
    roleData.material = materials(roleData.material, items, [], true)
    for (const item of Object.keys(roleData.fullValues)) {
        const { base, stop } = roleData.fullValues[item]
        roleData.fullValues[item] = { base: parseInt(base), stop: parseInt(stop) }
    }
    roleData.suitRole = roleData.suitRole.map(item => {
        const info = lodash.cloneDeep(roles.get(item))
        if (info && roleData.belongRole.includes(item)) info.isUp = true
        return info
    })
    return {data: roleData, url: 'sr/weapon/index'}
}


