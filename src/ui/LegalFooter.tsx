export default function LegalFooter() {
  return (
    <footer className="site-legal-footer">
      <small>© {new Date().getFullYear()} Foleoo. All rights reserved.</small>
      <nav aria-label="Legal information">
        <a href="/privacy">Privacy Policy</a>
        <a href="/terms">Terms and Conditions</a>
      </nav>
    </footer>
  );
}
