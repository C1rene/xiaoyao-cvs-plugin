import {
	Cfg
} from "../components/index.js";
import lodash from "lodash";
import {
	currentVersion,
	changelogs
} from "../components/Changelog.js";
import Common from "../components/Common.js";
import fs from "fs"
import { pathToFileURL } from 'node:url'

function loadHelp(name) {
	const file = helpPath + '/' + name
	const url = pathToFileURL(file)
	url.searchParams.set('version', String(fs.statSync(file).mtimeMs))
	return import(url.href)
}
const _path = process.cwd();

const helpPath = `${_path}/plugins/xiaoyao-cvs-plugin/resources/help`;
const path_ = `/plugins/xiaoyao-cvs-plugin/resources/common/layout/`;
export async function help(e, {
	render
}) {
	if (!/图鉴/.test(e.msg) && !Cfg.get("sys.help", false)) {
		return false;
	}
	const file = ['help-cfg.js', 'help-list.js'].find(name => fs.existsSync(helpPath + '/' + name))
	const def = await loadHelp('help-cfg_default.js')
	const help = file ? await loadHelp(file) : def
	const custom = lodash.isArray(help.helpCfg) ? { helpList: help.helpCfg } : help
	const helpCfg = lodash.defaults({}, custom.helpCfg, def.helpCfg)
	const helpList = lodash.cloneDeep(custom.helpList || def.helpList)
	let helpGroup = [];

	lodash.forEach(helpList, (group) => {
		if (group.auth && group.auth === "master" && !e.isMaster) {
			return;
		}

		lodash.forEach(group.list, (help) => {
			let icon = help.icon * 1;
			if (!icon) {
				help.css = `display:none`;
			} else {
				let x = (icon - 1) % 10,
					y = (icon - x - 1) / 10;
				help.css = `background-position:-${x * 50}px -${y * 50}px`;
			}

		});

		helpGroup.push(group);
	});

	return await Common.render_path("help/index", {
		helpCfg,
		helpGroup,
		element: 'default'
	}, {
		e,
		render,
		scale: 1.2
	}, path_)
}

export async function versionInfo(e, {
	render
}) {
	return await Common.render_path("help/version-info", {
		currentVersion,
		changelogs,
		elem: "cryo",
	}, {
		e,
		render,
		scale: 1.2
	}, path_)
}
