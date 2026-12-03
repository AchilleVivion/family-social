export default function Home() {
  return (
    <main
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        padding: "2rem",
        maxWidth: "40rem",
        margin: "0 auto",
        fontFamily: "ui-sans-serif, system-ui, sans-serif",
        lineHeight: 1.5,
      }}
    >
      <p style={{ letterSpacing: "0.04em", textTransform: "uppercase", fontSize: "0.75rem", opacity: 0.7 }}>
        Placeholder
      </p>
      <h1 style={{ fontSize: "2.25rem", fontWeight: 650, margin: "0.35rem 0 0.75rem" }}>
        FamilySocial
      </h1>
      <p style={{ margin: 0, opacity: 0.85 }}>
        Moments feed and messenger for a small family group. Sign-in will use ATProto
        OAuth; membership and Spaces ACL live on group-host (Fly). This app targets
        Vercel — OAuth is stubbed until client metadata and the group host URL are set.
      </p>
      <ul style={{ marginTop: "1.5rem", paddingLeft: "1.2rem", opacity: 0.85 }}>
        <li>
          Auth stub: <code>/api/auth/login</code>, <code>/api/auth/callback</code>
        </li>
        <li>
          Library stub: <code>lib/atproto/oauth.ts</code>
        </li>
        <li>Deploy: Vercel root directory <code>apps/web</code> (not live yet)</li>
      </ul>
    </main>
  );
}
