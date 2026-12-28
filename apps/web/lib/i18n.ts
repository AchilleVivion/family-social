export type Locale = "en" | "fr";
export type LanguageChoice = "device" | Locale;
export type ThemeId = "default" | "ocean" | "night";

const table = {
  checkingSignIn: ["Checking sign-in…", "Vérification de la connexion…"],
  loadingSignIn: ["Loading sign-in…", "Chargement de la connexion…"],
  signedInAtmosphere: ["Signed in with Atmosphere", "Connecté avec Atmosphere"],
  signOut: ["Sign out", "Se déconnecter"],
  appMenu: ["App menu", "Menu de l'application"],
  profile: ["Profile", "Profil"],
  settings: ["Settings", "Réglages"],
  notifications: ["Notifications", "Notifications"],
  loadingUnread: ["Loading unread counts", "Chargement des compteurs non lus"],
  markingRead: ["Marking as read", "Marquage comme lu"],
  yourGroups: ["Your groups", "Vos groupes"],
  createMomentsGroup: ["Create a moments group", "Créer un groupe Moments"],
  home: ["Home", "Accueil"],
  homeMoments: ["Moments from every Moments group", "Moments de chaque groupe Moments"],
  membersCount: ["{count} members", "{count} membres"],
  loadingGroups: ["Loading groups…", "Chargement des groupes…"],
  menuAndGroups: ["Menu and groups", "Menu et groupes"],
  moments: ["Moments", "Moments"],
  refreshFeed: ["Refresh feed", "Actualiser le fil"],
  allMomentsGroups: ["All Moments groups", "Tous les groupes Moments"],
  shareMoment: ["Share a moment", "Partager un moment"],
  noMoments: ["No moments yet in this view.", "Aucun moment dans cette vue pour le moment."],
  loadingMoments: ["Loading moments…", "Chargement des moments…"],
  messages: ["Messages", "Messages"],
  chats: ["Chats", "Discussions"],
  createMessagesGroup: ["Create a messages group", "Créer un groupe Messages"],
  noChats: ["No chats yet.", "Aucune discussion pour le moment."],
  backToChats: ["Back to chats", "Retour aux discussions"],
  chat: ["Chat", "Discussion"],
  loadingMessages: ["Loading messages", "Chargement des messages"],
  noMessages: ["No messages yet in this chat.", "Aucun message dans cette discussion."],
  send: ["Send", "Envoyer"],
  sending: ["Sending", "Envoi"],
  sent: ["Sent", "Envoyé"],
  failed: ["Failed", "Échec"],
  retry: ["Retry", "Réessayer"],
  messageChat: ["Message {name}", "Message à {name}"],
  groups: ["Groups", "Groupes"],
  phoneSections: ["Phone sections", "Sections téléphone"],
  momentsGroupChat: ["Moments group chat", "Discussion de groupe Moments"],
  messagesGroup: ["Messages group", "Groupe Messages"],
  contact: ["Contact", "Contact"],
  createGroup: ["Create group", "Créer le groupe"],
  creating: ["Creating…", "Création…"],
  close: ["Close", "Fermer"],
  name: ["Name", "Nom"],
  inviteCode: ["Invite code", "Code d'invitation"],
  inviteCodePlaceholder: ["optional if you are already a founder", "facultatif si vous êtes déjà fondateur"],
  momentsGroupHelp: ["This group gets a moments feed and a matching messages chat.", "Ce groupe reçoit un fil Moments et une discussion Messages associée."],
  messagesGroupHelp: ["This group stays in the chat list.", "Ce groupe reste dans la liste des discussions."],
  foundersHelp: ["This host starts groups for founders. Redeem an invite code if you have one.", "Cet hôte démarre des groupes pour les fondateurs. Utilisez un code d'invitation si vous en avez un."],
  couldNotCreateGroup: ["Could not create the group.", "Impossible de créer le groupe."],
  requestContact: ["Request a contact", "Demander un contact"],
  requestContactHelp: ["Send a contact request by Bluesky handle. People in the same group are already contacts. Someone outside the group accepts from Notifications.", "Envoyez une demande de contact avec un identifiant Bluesky. Les personnes du même groupe sont déjà contacts. Une personne hors du groupe accepte depuis Notifications."],
  blueskyHandle: ["Bluesky handle", "Identifiant Bluesky"],
  sendRequest: ["Send request", "Envoyer la demande"],
  requesting: ["Sending…", "Envoi…"],
  requestSendingTo: ["Sending a contact request to {name}…", "Envoi d'une demande de contact à {name}…"],
  requestSent: ["Contact request sent. They become a contact after they accept.", "Demande de contact envoyée. Vous serez contacts après leur acceptation."],
  couldNotRequestContact: ["Could not send that contact request.", "Impossible d'envoyer cette demande de contact."],
  conversationSettings: ["Conversation settings", "Réglages de la discussion"],
  conversationIcon: ["Conversation icon", "Icône de la discussion"],
  conversationName: ["Conversation name", "Nom de la discussion"],
  saveConversation: ["Save", "Enregistrer"],
  saving: ["Saving…", "Enregistrement…"],
  preparingPhoto: ["Preparing photo…", "Préparation de la photo…"],
  photoStillTooLarge: [
    "This photo is still larger than {limit} after compression. Choose a smaller photo.",
    "Cette photo dépasse encore {limit} après compression. Choisissez une photo plus petite.",
  ],
  couldNotPreparePhoto: [
    "Could not prepare that photo. Try a JPEG or PNG.",
    "Impossible de préparer cette photo. Essayez un JPEG ou un PNG.",
  ],
  saved: ["Saved", "Enregistré"],
  couldNotSaveConversation: ["Could not save that conversation.", "Impossible d'enregistrer cette discussion."],
  addPhotoIcon: ["Add a photo icon", "Ajouter une icône photo"],
  members: ["Members", "Membres"],
  removeGroup: ["Remove group", "Supprimer le groupe"],
  removeGroupHelp: ["Removing this group deletes it for every member.", "Supprimer ce groupe l'efface pour chaque membre."],
  removing: ["Removing…", "Suppression…"],
  couldNotRemoveGroup: ["Could not remove that group.", "Impossible de supprimer ce groupe."],
  confirmRemoveGroup: ["Remove this group for every member?", "Supprimer ce groupe pour chaque membre ?"],
  profileHelp: ["Signed in with your Atmosphere account. Posts stay on member PDSes.", "Connecté avec votre compte Atmosphere. Les publications restent sur les PDS des membres."],
  handle: ["Handle", "Identifiant"],
  did: ["DID", "DID"],
  feedView: ["Feed view", "Vue du fil"],
  settingsHelp: ["FamilySocial does not store family posts or messages on this server. Records stay on each member's PDS, gated by the group host.", "FamilySocial ne stocke pas les publications ni les messages familiaux sur ce serveur. Les enregistrements restent sur le PDS de chaque membre, filtrés par l'hôte de groupes."],
  language: ["Language", "Langue"],
  languageDevice: ["Device language", "Langue de l'appareil"],
  languageEnglish: ["English", "Anglais"],
  languageFrench: ["French", "Français"],
  theme: ["Color theme", "Thème de couleur"],
  themeDefault: ["Pink, purple, and blue", "Rose, violet et bleu"],
  themeOcean: ["Ocean", "Océan"],
  themeNight: ["Night", "Nuit"],
  cookieConsentTitle: ["Allow cookies for settings", "Autoriser les cookies pour les réglages"],
  cookieConsentHelp: [
    "FamilySocial can remember language and color theme in a cookie. Sign-in still works if you decline.",
    "FamilySocial peut mémoriser la langue et le thème de couleur dans un cookie. La connexion fonctionne toujours si vous refusez.",
  ],
  cookieAllow: ["Allow cookies", "Autoriser les cookies"],
  cookieDecline: ["Decline", "Refuser"],
  cookieAllowing: ["Allowing…", "Autorisation…"],
  cookieDeclining: ["Declining…", "Refus…"],
  loadingNotifications: ["Loading notifications…", "Chargement des notifications…"],
  noNotifications: ["No notifications yet.", "Aucune notification pour le moment."],
  inviteTo: ["Invite to {name}", "Invitation à {name}"],
  contactRequestFrom: ["Contact request from {name}", "Demande de contact de {name}"],
  accept: ["Accept", "Accepter"],
  accepting: ["Accepting…", "Acceptation…"],
  declineInvite: ["Decline", "Refuser"],
  decliningInvite: ["Declining…", "Refus…"],
  couldNotAcceptInvite: ["Could not accept that invite.", "Impossible d'accepter cette invitation."],
  couldNotDeclineInvite: ["Could not decline that invite.", "Impossible de refuser cette invitation."],
  contactAccepted: ["{name} accepted your contact request. You are now contacts.", "{name} a accepté votre demande de contact. Vous êtes maintenant contacts."],
  leaveGroup: ["Leave group", "Quitter le groupe"],
  leaveGroupHelp: ["Leaving removes this group from your list. Other members keep the group.", "Quitter retire ce groupe de votre liste. Les autres membres conservent le groupe."],
  leaving: ["Leaving…", "Départ…"],
  couldNotLeaveGroup: ["Could not leave that group.", "Impossible de quitter ce groupe."],
  confirmLeaveGroup: ["Leave this group?", "Quitter ce groupe ?"],
  removeContact: ["Remove contact", "Retirer le contact"],
  removeContactHelp: ["Removing a contact ends the chat for both people.", "Retirer un contact met fin à la discussion pour les deux personnes."],
  confirmRemoveContact: ["Remove this contact for both of you?", "Retirer ce contact pour vous deux ?"],
  couldNotRemoveContact: ["Could not remove that contact.", "Impossible de retirer ce contact."],
  postedIn: ["{author} posted in {group}", "{author} a publié dans {group}"],
  handleField: ["Handle", "Identifiant"],
  signInHelp: ["Sign in with your Atmosphere or Bluesky handle. Your account stays on your public PDS; this app does not keep family posts on our server.", "Connectez-vous avec votre identifiant Atmosphere ou Bluesky. Votre compte reste sur votre PDS public ; cette application ne conserve pas les publications familiales sur notre serveur."],
  signIn: ["Sign in with Atmosphere", "Se connecter avec Atmosphere"],
  continuing: ["Continuing…", "Poursuite…"],
  startingSignIn: ["Starting sign-in…", "Démarrage de la connexion…"],
  createAccount: ["Create an account", "Créer un compte"],
  creatingAccount: ["Starting account creation…", "Démarrage de la création du compte…"],
  createAccountHelp: [
    "Create a Bluesky account on the public PDS. A family admin still has to invite the new handle. A new account is not in the family yet.",
    "Créez un compte Bluesky sur le PDS public. Un administrateur de la famille doit encore inviter le nouvel identifiant. Un nouveau compte n'est pas encore dans la famille.",
  ],
  couldNotStartCreateAccount: [
    "Could not start account creation.",
    "Impossible de démarrer la création du compte.",
  ],
  signInCancelled: ["Sign-in was cancelled.", "La connexion a été annulée."],
  signInMissingCode: ["Sign-in did not return an authorization code.", "La connexion n'a pas renvoyé de code d'autorisation."],
  signInFailed: ["Sign-in failed. Try again with your Atmosphere handle.", "La connexion a échoué. Réessayez avec votre identifiant Atmosphere."],
  couldNotStartSignIn: ["Could not start sign-in.", "Impossible de démarrer la connexion."],
  loadFamilyFailed: ["Could not load family data.", "Impossible de charger les données familiales."],
  loadFeedFailed: ["Could not load this feed.", "Impossible de charger ce fil."],
  loadChatFailed: ["Could not load this chat.", "Impossible de charger cette discussion."],
  saveReactionFailed: ["Could not save that reaction.", "Impossible d'enregistrer cette réaction."],
  requestFailed: ["Request failed.", "La requête a échoué."],
  membersOf: ["{name} members", "Membres de {name}"],
  loadingMembers: ["Loading members…", "Chargement des membres…"],
  administrator: ["Administrator", "Administrateur"],
  member: ["Member", "Membre"],
  remove: ["Remove", "Retirer"],
  inviteMember: ["Invite a member", "Inviter un membre"],
  inviteNamed: ["Invite {name}", "Inviter {name}"],
  inviting: ["Inviting…", "Invitation…"],
  inviteHandle: ["Invite handle", "Inviter un identifiant"],
  noContactsToInvite: ["No contacts left to invite from the messages list.", "Aucun contact restant à inviter depuis la liste Messages."],
  adminOnlyInvite: ["Only a group administrator can invite members.", "Seul un administrateur du groupe peut inviter des membres."],
  inviteSent: ["Invite sent to {name}.", "Invitation envoyée à {name}."],
  couldNotLoadMembers: ["Could not load members.", "Impossible de charger les membres."],
  couldNotInvite: ["Could not send that invite.", "Impossible d'envoyer cette invitation."],
  couldNotRemoveMember: ["Could not remove that member.", "Impossible de retirer ce membre."],
  shareMomentTitle: ["Share a moment", "Partager un moment"],
  moment: ["Moment", "Moment"],
  addPhoto: ["Add a photo", "Ajouter une photo"],
  post: ["Post", "Publier"],
  sharing: ["Sharing…", "Publication…"],
  shareNeedContent: ["Write a caption or add a photo.", "Écrivez une légende ou ajoutez une photo."],
  couldNotShare: ["Could not share that moment.", "Impossible de partager ce moment."],
  shareInGroup: ["Share a moment in {name}", "Partager un moment dans {name}"],
  photo: ["Photo", "Photo"],
  zoomPanPhoto: ["Zoom and pan photo", "Zoomer et déplacer la photo"],
  photoUnavailable: ["Photo unavailable", "Photo indisponible"],
  comments: ["Comments", "Commentaires"],
  noComments: ["No comments yet.", "Aucun commentaire pour le moment."],
  comment: ["Comment", "Commenter"],
  writeComment: ["Write a comment", "Écrire un commentaire"],
  posting: ["Posting…", "Publication…"],
  couldNotComment: ["Could not post that comment.", "Impossible de publier ce commentaire."],
  addReaction: ["Add reaction", "Ajouter une réaction"],
  yourReaction: ["Your reaction {emoji}", "Votre réaction {emoji}"],
  chooseReaction: ["Choose a reaction", "Choisir une réaction"],
  preview: ["Preview", "Aperçu"],
  loading: ["Loading…", "Chargement…"],
  justNow: ["Just now", "À l'instant"],
  you: ["You", "Vous"],
  homeScreenTitle: ["Home screen", "Écran d'accueil"],
  homeScreenHelp: [
    "Add FamilySocial to your phone home screen to open it like an app, without the browser bars.",
    "Ajoutez FamilySocial à l'écran d'accueil du téléphone pour l'ouvrir comme une application, sans les barres du navigateur.",
  ],
  alreadyOnHomeScreen: [
    "FamilySocial is open from your home screen.",
    "FamilySocial est ouvert depuis votre écran d'accueil.",
  ],
  iosInstallHelp: [
    "On iPhone, tap Share, then Add to Home Screen. The icon uses the FamilySocial name.",
    "Sur iPhone, touchez Partager, puis Sur l'écran d'accueil. L'icône utilise le nom FamilySocial.",
  ],
  androidInstallHelp: [
    "On Android, Chrome can offer Install when this browser allows it. You can also use the browser menu.",
    "Sur Android, Chrome peut proposer Installer lorsque ce navigateur l'autorise. Vous pouvez aussi utiliser le menu du navigateur.",
  ],
  installApp: ["Install FamilySocial", "Installer FamilySocial"],
  installingApp: ["Installing…", "Installation…"],
  installAccepted: ["FamilySocial was added to this device.", "FamilySocial a été ajouté à cet appareil."],
  installDismissed: ["Install was cancelled.", "L'installation a été annulée."],
  installFailed: ["Could not start the install.", "Impossible de démarrer l'installation."],
  phoneNotificationsTitle: ["Phone notifications", "Notifications du téléphone"],
  checkingPhoneNotifications: ["Checking phone notifications…", "Vérification des notifications du téléphone…"],
  notificationsOffHelp: [
    "Turn on phone notifications for new messages, contact requests, and comments on moments. FamilySocial asks only after you choose this.",
    "Activez les notifications du téléphone pour les nouveaux messages, les demandes de contact et les commentaires sur les moments. FamilySocial ne demande l'autorisation qu'après votre choix.",
  ],
  enableNotifications: ["Turn on phone notifications", "Activer les notifications du téléphone"],
  disableNotifications: ["Turn off phone notifications", "Désactiver les notifications du téléphone"],
  turningOnNotifications: ["Turning on notifications…", "Activation des notifications…"],
  turningOffNotifications: ["Turning off notifications…", "Désactivation des notifications…"],
  notificationsOn: ["Phone notifications are on for this device.", "Les notifications du téléphone sont activées sur cet appareil."],
  notificationsBlocked: [
    "Notifications are blocked in this browser. Allow them in the phone settings, then try again.",
    "Les notifications sont bloquées dans ce navigateur. Autorisez-les dans les réglages du téléphone, puis réessayez.",
  ],
  notificationsUnsupported: [
    "This browser cannot show phone notifications.",
    "Ce navigateur ne peut pas afficher les notifications du téléphone.",
  ],
  notificationsUnconfigured: [
    "Phone notifications are not set up on the server yet. The rest of FamilySocial still works.",
    "Les notifications du téléphone ne sont pas encore configurées sur le serveur. Le reste de FamilySocial fonctionne toujours.",
  ],
  iosNotificationsNeedHomeScreen: [
    "On iPhone, phone notifications work only after you add FamilySocial to the Home Screen, and only on iOS 16.4 or later.",
    "Sur iPhone, les notifications du téléphone fonctionnent seulement après l'ajout de FamilySocial à l'écran d'accueil, et seulement à partir d'iOS 16.4.",
  ],
  couldNotEnableNotifications: ["Could not turn on phone notifications.", "Impossible d'activer les notifications du téléphone."],
  couldNotDisableNotifications: ["Could not turn off phone notifications.", "Impossible de désactiver les notifications du téléphone."],
  couldNotCheckNotifications: ["Could not check phone notifications.", "Impossible de vérifier les notifications du téléphone."],
} as const satisfies Record<string, readonly [string, string]>;

export type MessageKey = keyof typeof table;

function dictionary(index: 0 | 1): Record<MessageKey, string> {
  const next = {} as Record<MessageKey, string>;
  for (const key of Object.keys(table) as MessageKey[]) {
    next[key] = table[key][index];
  }
  return next;
}

export const dictionaries: Record<Locale, Record<MessageKey, string>> = {
  en: dictionary(0),
  fr: dictionary(1),
};

export function resolveLocale(
  choice: LanguageChoice | null | undefined,
  deviceLanguage: string | undefined,
): Locale {
  if (choice === "en" || choice === "fr") return choice;
  const value = (deviceLanguage ?? "").toLowerCase();
  if (value.startsWith("fr")) return "fr";
  return "en";
}

export function translate(
  locale: Locale,
  key: MessageKey,
  vars?: Record<string, string | number>,
): string {
  let text = dictionaries[locale][key] ?? dictionaries.en[key] ?? key;
  if (!vars) return text;
  for (const [name, value] of Object.entries(vars)) {
    text = text.replaceAll(`{${name}}`, String(value));
  }
  return text;
}

export function isThemeId(value: string | null | undefined): value is ThemeId {
  return value === "default" || value === "ocean" || value === "night";
}

export function isLanguageChoice(value: string | null | undefined): value is LanguageChoice {
  return value === "device" || value === "en" || value === "fr";
}
