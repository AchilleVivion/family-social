export function memberSpacePolicy() {
  return {
    $type: "org.atgrp.policy",
    grants: [
      { role: "admin", read: true, write: true },
      { role: "member", read: true, write: true },
    ],
    publicRead: false,
    unlisted: false,
  };
}
