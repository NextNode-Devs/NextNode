export {
  getConversation,
  listConversations,
  listMessages,
  markRead,
  PAGE_SIZE,
} from "./api/conversations-api";
export {
  isConversationId,
  MESSAGE_MAX,
  awayNotice,
  isGroupChat,
  nameOf,
  otherParticipant,
  statusLabelOf,
  SUBJECT_LABEL,
  type Conversation,
  type Message,
  type Participant,
  type SubjectKind,
} from "./model/conversation";
export {
  FRAME,
  parseClosed,
  parseMessageNew,
  parseOpened,
  parsePresence,
  parseSendError,
  parseTyping,
  presenceQueryFrame,
  sendFrame,
  typingFrame,
  type ConversationClosed,
  type MessageNew,
  type Presence,
  type SendError,
  type Typing,
} from "./model/frames";
// NN-32 (#88, A5 #179): the dashboard inbox tabs.
export {
  INBOX_TAB_LABEL,
  INBOX_TABS,
  unreadByTab,
  unreadText,
  type InboxItem,
  type InboxTab,
} from "./model/inbox";
