import {
	AtlasAlias, getBasicVoide
} from "./xiaoyao_image.js";
import { srAtlasAlias } from './srGallery.js';
import {
	rule as adminRule,
	sysCfg,
	updateMiaoPlugin
} from "./admin.js";
import {
	rule as userRule,
	delStoken,
	updCookie,
	userInfo,
	gclog,
	mytoken,
	cookiesDocHelp
} from "./user.js";
import {
	rule as topupLoginRule,
	qrCodeLogin
} from './mhyTopUpLogin.js';

export {
	delStoken,
	qrCodeLogin,
	gclog,
	mytoken,
	getBasicVoide,
	updateMiaoPlugin,
	userInfo,
	sysCfg,
	updCookie,
	AtlasAlias,
	srAtlasAlias,
	cookiesDocHelp
};

let rule = {
	...userRule,
	...adminRule,
	...topupLoginRule,
	AtlasAlias: {
		reg: "^(#(.*)|.*图鉴)$"
	},
	srAtlasAlias: {
		reg: "^((#|\\*)(.*)|.*图鉴)$"
	},
	getBasicVoide: {
		reg: '#?(动态|幻影)'
	}
};

export { rule };
