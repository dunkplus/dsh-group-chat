// 集中定义群聊页签标识、接口路径和空模型目录。

var TAB_ID = "@dunkplus/dsh-dev-team-chat/activity";
var TAB_KIND = "dev-team-chat";
var STATE_URL = "/plugins/dev-team-chat/state";
var CHAT_URL = "/plugins/dev-team-chat/chat";
var SEND_URL = "/plugins/dev-team-chat/send";
var MODEL_URL = "/plugins/dev-team-chat/member/model";
var SESSIONS_URL = "/plugins/dev-team-chat/sessions";
var ROLES_URL = "/plugins/dev-team-chat/roles";
var EMPTY_SNAPSHOT = { status: "idle", groups: [], failures: [] };
const PANEL_BASE = "/plugins/dev-team-chat";
const TASK_STALL_MINUTES = 20;
const PANEL_AWAY_MINUTES = 5;

export { TAB_ID, TAB_KIND, STATE_URL, CHAT_URL, SEND_URL, MODEL_URL, SESSIONS_URL, ROLES_URL, EMPTY_SNAPSHOT, PANEL_BASE, TASK_STALL_MINUTES, PANEL_AWAY_MINUTES };
