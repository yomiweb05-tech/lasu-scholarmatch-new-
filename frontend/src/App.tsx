import { FormEvent, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle, ArrowDownUp, ArrowRight, Bell, Bookmark, BookOpenCheck, Building2, CalendarDays, Check,
  CheckCircle, ChevronDown, CircleHelp, Compass, Eye, EyeOff, GraduationCap, Hash, Layers, LayoutDashboard,
  Loader2, LogOut, Mail, MapPin, Menu, Pencil, Search, ShieldCheck, SlidersHorizontal, Sparkles, TrendingUp, UserRound, Wallet, X,
} from "lucide-react";
import { api, Application, DetectResult, Notification, Profile, Scholarship, User, registerUser, resendVerificationEmail, verifyEmail } from "./api";
import { OfflineIndicator, PWAInstallButton } from "./usePWAInstall";

type Tab = "overview" | "discover" | "saved" | "applications" | "profile" | "admin";
type LoginResult = { access_token: string; user: User };
type Listing = { items: Scholarship[]; total: number };
type Metrics = { students: number; administrators: number; active_scholarships: number; saved_scholarships: number; tracked_applications: number; recommendations: number };
type AdminUser = { id: number; full_name: string; email: string; created_at?: string };

const emptyProfile: Profile = {
  full_name: "", email: "", matric_number: "", faculty: "", department: "",
  academic_level: "", cgpa: null, financial_need_category: "",
  scholarship_interests: [], achievements: [], profile_completion: 0,
  recommendations_ready: false,
  missing_recommendation_fields: ["Faculty", "Department", "Academic level", "CGPA", "Scholarship interests"],
};

const navItems: { key: Tab; label: string; icon: typeof LayoutDashboard }[] = [
  { key: "overview", label: "Overview", icon: LayoutDashboard },
  { key: "discover", label: "Explore scholarships", icon: Compass },
  { key: "saved", label: "Saved scholarships", icon: Bookmark },
  { key: "applications", label: "My applications", icon: BookOpenCheck },
  { key: "profile", label: "My profile", icon: UserRound },
];

function SplashScreen({ onComplete }: { onComplete: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onComplete, 2000);
    return () => clearTimeout(timer);
  }, [onComplete]);

  return (
    <div className="splash-screen" role="presentation" aria-hidden="true">
      <div className="splash-content">
        <div className="splash-logo">
          <img src="/lasu_logo.jpg" alt="LASU ScholarMatch" />
        </div>
        <div className="splash-title">
          <span className="splash-word">Scholar</span><span className="splash-word highlight">Match</span>
        </div>
        <p className="splash-tagline">LASU STUDENT PLATFORM</p>
        <div className="splash-ring" />
        <div className="splash-ring ring-2" />
        <div className="splash-ring ring-3" />
      </div>
    </div>
  );
}

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [tab, setTab] = useState<Tab>("overview");
  const [navOpen, setNavOpen] = useState(false);
  const [profile, setProfile] = useState<Profile>(emptyProfile);
  const [recommendations, setRecommendations] = useState<Scholarship[]>([]);
  const [scholarships, setScholarships] = useState<Scholarship[]>([]);
  const [scholarshipTotal, setScholarshipTotal] = useState(0);
  const [scholarshipPage, setScholarshipPage] = useState(1);
  const [saved, setSaved] = useState<Scholarship[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [country, setCountry] = useState("");
  const [sort, setSort] = useState("relevance");
  const [adminMode, setAdminMode] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  // Email verification state
  const [verificationMode, setVerificationMode] = useState<"notice" | "success" | "error" | null>(null);
  const [verificationEmail, setVerificationEmail] = useState("");
  const [verificationErrorMessage, setVerificationErrorMessage] = useState("");

  const loadStudentData = useCallback(async () => {
    if (!user || user.role !== "student") return;
    setLoading(true);
    try {
      const [profileResult, recs, savedResult, apps] = await Promise.all([
        api<Profile>("/students/profile"),
        api<Scholarship[]>("/students/recommendations"),
        api<Scholarship[]>("/students/saved-scholarships"),
        api<Application[]>("/applications"),
      ]);
      setProfile(profileResult);
      setRecommendations(recs);
      setSaved(savedResult);
      setApplications(apps);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load your workspace.");
    } finally {
      setLoading(false);
    }
  }, [user]);

  const loadScholarships = useCallback(async () => {
    const params = new URLSearchParams({ page: String(scholarshipPage), page_size: "24", sort });
    if (search.trim()) params.set("search", search.trim());
    if (category) params.set("category", category);
    if (country) params.set("country", country);
    try {
      const result = await api<Listing>(`/scholarships?${params}`);
      setScholarships(result.items);
      setScholarshipTotal(result.total);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load scholarships.");
    }
  }, [scholarshipPage, search, category, country, sort]);

  const handleSearchChange = useCallback((value: string) => {
    setSearch(value);
    setScholarshipPage(1);
  }, []);
  const handleCategoryChange = useCallback((value: string) => {
    setCategory(value);
    setScholarshipPage(1);
  }, []);
  const handleCountryChange = useCallback((value: string) => {
    setCountry(value);
    setScholarshipPage(1);
  }, []);
  const handleSortChange = useCallback((value: string) => {
    setSort(value);
    setScholarshipPage(1);
  }, []);

  const loadNotifications = useCallback(async () => {
    try {
      const result = await api<Notification[]>("/notifications");
      setNotifications(result);
    } catch {
      setNotifications([]);
    }
  }, []);

  const verificationInFlightRef = useRef<string | null>(null);

  useEffect(() => {
    localStorage.removeItem("scholarmatch-auth-source");
    if (new URLSearchParams(window.location.search).get("token")) return;
    const token = localStorage.getItem("scholarmatch-token");
    if (!token) return;
    api<User>("/auth/me").then(setUser).catch(() => localStorage.removeItem("scholarmatch-token"));
  }, []);

  useEffect(() => {
    if (user) void loadNotifications();
    else setNotifications([]);
  }, [user, loadNotifications]);

  useEffect(() => {
    if (user?.role === "student") void loadStudentData();
    if (user?.role === "admin") {
      setTab("admin");
      setAdminMode(false);
      api<Metrics>("/admin/dashboard").then(setMetrics).catch((reason: unknown) =>
        setError(reason instanceof Error ? reason.message : "Could not load administrator metrics."),
      );
    }
  }, [user, loadStudentData]);

  useEffect(() => {
    if (user?.role === "student" && tab === "discover") void loadScholarships();
  }, [user, tab, loadScholarships]);

  // Handle email verification from URL token and take user directly to their dashboard
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const token = urlParams.get("token");
    if (!token || verificationInFlightRef.current === token) return;
    verificationInFlightRef.current = token;
    window.history.replaceState({}, document.title, "/");
    setShowSplash(false);
    verifyEmail(token)
      .then((result) => {
        if (result.verified && result.access_token && result.user) {
          localStorage.setItem("scholarmatch-token", result.access_token);
          setUser(result.user);
          setProfile((prev) => ({
            ...prev,
            full_name: result.user!.full_name,
            email: result.user!.email,
          }));
          setTab("overview");
          setVerificationMode(null);
          setError("");
        } else if (result.verified) {
          setVerificationMode("success");
        } else {
          setVerificationMode("error");
          setVerificationErrorMessage(result.message);
        }
      })
      .catch((reason) => {
        setVerificationMode("error");
        setVerificationErrorMessage(reason instanceof Error ? reason.message : "Verification failed. Please try again.");
      });
  }, []);

  const handleAuth = async (event: FormEvent<HTMLFormElement>, mode: "login" | "register") => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = Object.fromEntries(form.entries());
    setError("");
    try {
      if (mode === "register") {
        const password = String(payload.password);
        if (password.length < 10) {
          setError("Password must be at least 10 characters long.");
          return;
        }
        const result = await registerUser({
          full_name: String(payload.full_name),
          email: String(payload.email),
          password,
        });
        if (result.auto_verified && result.access_token && result.user) {
          localStorage.setItem("scholarmatch-token", result.access_token);
          setUser(result.user);
          setProfile((prev) => ({
            ...prev,
            full_name: result.user!.full_name,
            email: result.user!.email,
          }));
          setTab("overview");
        } else {
          setVerificationEmail(String(payload.email));
          setVerificationMode("notice");
        }
      } else {
        const result = await api<LoginResult>(`/auth/${mode}`, {
          method: "POST", body: JSON.stringify(payload),
        });
        localStorage.setItem("scholarmatch-token", result.access_token);
        setUser(result.user);
        setProfile((prev) => ({
          ...prev,
          full_name: result.user.full_name,
          email: result.user.email,
        }));
        if (result.user.role === "admin") {
          setTab("admin");
        }
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to sign in.");
    }
  };

  const logout = () => {
    localStorage.removeItem("scholarmatch-token");
    setUser(null);
    setProfile(emptyProfile);
    setTab("overview");
  };

  const updateProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    const interests = String(form.get("scholarship_interests") ?? "").split(",").map((x) => x.trim()).filter(Boolean);
    const achievements = String(form.get("achievements") ?? "").split("\n").map((x) => x.trim()).filter(Boolean);
    const payload = {
      full_name: String(form.get("full_name") ?? ""),
      matric_number: String(form.get("matric_number") ?? ""),
      faculty: String(form.get("faculty") ?? "").trim() || null,
      department: String(form.get("department") ?? "").trim() || null,
      academic_level: String(form.get("academic_level") ?? "").trim() || null,
      cgpa: String(form.get("cgpa") ?? "").trim() ? Number(String(form.get("cgpa") ?? "").trim()) : null,
      financial_need_category: String(form.get("financial_need_category") ?? "").trim() || null,
      scholarship_interests: interests,
      achievements,
    };
    try {
      const result = await api<Profile>("/students/profile", { method: "PUT", body: JSON.stringify(payload) });
      setProfile(result);
      setTab("overview");
      await loadStudentData();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Profile could not be saved.");
    }
  };

  const saveScholarship = async (item: Scholarship, isSaved: boolean) => {
    try {
      await api(`/scholarships/${item.id}/save`, { method: isSaved ? "DELETE" : "POST" });
      await loadStudentData();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update saved scholarships.");
    }
  };

  const addApplication = async (item: Scholarship): Promise<boolean> => {
    try {
      await api("/applications", { method: "POST", body: JSON.stringify({ scholarship_id: item.id }) });
      await loadStudentData();
      setTab("applications");
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not track application.");
      return false;
    }
  };

  const updateApplication = async (application: Application, application_status: string) => {
    try {
      await api(`/applications/${application.id}`, {
        method: "PUT", body: JSON.stringify({ application_status }),
      });
      await loadStudentData();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Application status could not be updated.");
    }
  };

  const visibleScholarships = useMemo(() => scholarships, [scholarships]);
  const savedIds = useMemo(() => new Set(saved.map((item) => item.id)), [saved]);
  const trackedIds = useMemo(() => new Set(applications.map((item) => item.scholarship_id)), [applications]);

  // Show verification pages
  if (verificationMode === "notice") {
    return <VerificationNotice email={verificationEmail} onBackToLogin={() => setVerificationMode(null)} />;
  }
  if (verificationMode === "success") {
    return <VerificationSuccess />;
  }
  if (verificationMode === "error") {
    return <VerificationError message={verificationErrorMessage} />;
  }

  return (
    <div className="app-shell">
      <OfflineIndicator />
      {showSplash && <SplashScreen onComplete={() => setShowSplash(false)} />}
      {!user ? (
        <AuthScreen onSubmit={handleAuth} error={error} initialAdmin={adminMode} />
      ) : (
        <>
          <aside className={`sidebar ${navOpen ? "nav-open" : ""}`}>
        <a className="brand" href="#" onClick={(event) => { event.preventDefault(); setTab(user.role === "admin" ? "admin" : "overview"); setNavOpen((open) => !open); }}>
          <span className="brand-mark"><img src="/lasu_logo.jpg" alt="LASU ScholarMatch" /></span>
          <span>Scholar<span className="brand-light">Match</span><small>{user.role === "admin" ? "ADMIN PORTAL" : "LASU STUDENT PLATFORM"}</small></span>
        </a>
        <div className="workspace-label">WORKSPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          {(user.role === "admin" ? [] : navItems).map(({ key, label, icon: Icon }) => (
            <button key={key} className={`nav-item ${tab === key ? "active" : ""}`} onClick={() => { setTab(key); setNavOpen(false); }}>
              <Icon size={18} /><span>{label}</span>{key === "saved" && saved.length > 0 && <span className="nav-count">{saved.length}</span>}
            </button>
          ))}
          {user.role === "admin" && (
            <button className="nav-item admin-nav active" onClick={() => { setTab("admin"); setNavOpen(false); }}>
              <ShieldCheck size={18} /><span>Admin Portal</span>
            </button>
          )}
        </nav>
        <div className="sidebar-bottom">
          {user.role !== "admin" && (
            <div className="help-card"><span className="help-icon"><CircleHelp size={17} /></span><strong>Need a hand?</strong><p>Explore the guide to get the most from your scholarship search.</p><button onClick={() => setGuideOpen(true)}>Explore guide <ArrowRight size={14} /></button></div>
          )}
          <div className="user-mini"><div className="avatar">{user.full_name.slice(0, 1).toUpperCase()}</div><div className="user-mini-copy"><strong>{user.full_name}</strong><span>{user.role === "admin" ? "Administrator" : "LASU Student"}</span></div><button className="icon-button" aria-label="Sign out" onClick={logout}><LogOut size={17} /></button></div>
          <PWAInstallButton variant="sidebar" onAfterClick={() => setNavOpen(false)} />
          {user.role !== "admin" && (
            <button className={`nav-item admin-nav ${tab === "admin" ? "active" : ""}`} onClick={() => { setAdminMode(true); logout(); }}><ShieldCheck size={18} /><span>Admin Portal</span></button>
          )}
        </div>
      </aside>
      {navOpen && <div className="nav-overlay" onClick={() => setNavOpen(false)} />}

      <main className="main-area">
        <header className="topbar">
          <button className="hamburger-button" aria-label="Toggle menu" onClick={() => setNavOpen((open) => !open)}>
            <Menu size={20} />
          </button>
          <div className="breadcrumb">ScholarMatch <span>/</span> <strong>{tab === "overview" ? "Overview" : navItems.find((item) => item.key === tab)?.label ?? "Administration"}</strong></div>
          <div className="topbar-actions">
            <div className="notif-wrap">
              <button className={`icon-button notification-button ${notifications.some((item) => !item.is_read) ? "has-unread" : ""}`} aria-label="Notifications" aria-expanded={notifOpen} onClick={() => { setNotifOpen((open) => !open); if (!notifOpen) void loadNotifications(); }}>
                <Bell size={18} />
                {notifications.some((item) => !item.is_read) && <i />}
              </button>
              {notifOpen && (
                <div className="notif-panel">
                  <div className="notif-head"><strong>Notifications</strong><span>{notifications.filter((item) => !item.is_read).length} new</span></div>
                  {notifications.length ? (
                    <ul className="notif-list">
                      {notifications.map((item) => (
                        <li key={item.id} className={item.is_read ? "" : "unread"}>
                          <strong>{item.title}</strong>
                          <p>{item.message}</p>
                          <small>{formatDate(item.created_at)}</small>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="notif-empty"><Bell size={22} /><p>You're all caught up.</p></div>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>
        {error && <div role="alert" className="alert"><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError("")}><X size={16} /></button></div>}
        {loading && <div className="loading-line">Updating your workspace...</div>}

        {user.role === "admin" ? (
          <AdminView tab={tab} metrics={metrics} onMetricsChange={setMetrics} />
        ) : (
          <StudentView
            tab={tab} setTab={setTab} profile={profile} recommendations={recommendations}
            scholarships={visibleScholarships} scholarshipTotal={scholarshipTotal}
            scholarshipPage={scholarshipPage} onPageChange={setScholarshipPage}
            saved={saved} applications={applications}
            savedIds={savedIds} trackedIds={trackedIds} search={search} setSearch={handleSearchChange}
            category={category} setCategory={handleCategoryChange} country={country} setCountry={handleCountryChange}
            sort={sort} setSort={handleSortChange}
            onProfileSave={updateProfile} onSave={saveScholarship}
            onTrack={addApplication} onStatus={updateApplication}
          />
        )}
        <footer className="footer-note"><span>ScholarMatch helps LASU students discover and track scholarship opportunities. Always verify listing details with the provider before applying.</span><button className="text-button footer-admin" onClick={() => { if (user.role === "admin") { setTab("admin"); } else { setAdminMode(true); logout(); } }}><ShieldCheck size={13} /> Admin</button></footer>
      </main>
      {guideOpen && <GuideModal onClose={() => setGuideOpen(false)} onNavigate={(target) => { setTab(target); setGuideOpen(false); setNavOpen(false); }} />}
        </>
      )}
    </div>
  );
}

function GuideModal({ onClose, onNavigate }: { onClose: () => void; onNavigate: (tab: Tab) => void }) {
  const steps: { icon: ReactNode; title: string; text: string; target: Tab; cta: string }[] = [
    { icon: <UserRound size={18} />, title: "Build your profile", text: "Add your faculty, department, academic level, CGPA and interests. The more complete your profile, the sharper your matches.", target: "profile", cta: "Open my profile" },
    { icon: <Compass size={18} />, title: "Find opportunities", text: "Browse the directory, filter by category or country, and sort by closing soon or award amount.", target: "discover", cta: "Explore scholarships" },
    { icon: <Sparkles size={18} />, title: "Check a link", text: "Paste any scholarship link on the Discover page. We read the page and tell you whether it fits your profile, or recommend it as general.", target: "discover", cta: "Try the link detector" },
    { icon: <Bookmark size={18} />, title: "Save what stands out", text: "Save promising scholarships to keep them close while you prepare your application.", target: "saved", cta: "View saved list" },
    { icon: <BookOpenCheck size={18} />, title: "Track applications", text: "Move each application through planning, in progress, submitted and awarded from your tracker.", target: "applications", cta: "Open tracker" },
  ];
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="guide-modal" role="dialog" aria-modal="true" aria-label="ScholarMatch guide" onClick={(event) => event.stopPropagation()}>
        <div className="guide-head">
          <div><div className="eyebrow"><CircleHelp size={14} /> SCHOLARMATCH GUIDE</div><h2>Make the most of your search.</h2></div>
          <button className="icon-button" aria-label="Close guide" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="guide-steps">
          {steps.map((step) => (
            <div key={step.title} className="guide-step">
              <span className="guide-step-icon">{step.icon}</span>
              <div><strong>{step.title}</strong><p>{step.text}</p><button className="text-button" onClick={() => onNavigate(step.target)}>{step.cta} <ArrowRight size={14} /></button></div>
            </div>
          ))}
        </div>
        <div className="guide-note"><ShieldCheck size={15} /><span>Always verify scholarship details with the provider before applying.</span></div>
      </div>
    </div>
  );
}

// Animated Dropdown Component
function AnimatedDropdown<T extends string>({
  label,
  value,
  onChange,
  options,
  icon: Icon,
  placeholder,
  ariaLabel,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string }[];
  icon: ReactNode;
  placeholder?: string;
  ariaLabel: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setHighlightedIndex(-1);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isOpen) return;
      if (event.key === "Escape") {
        setIsOpen(false);
        setHighlightedIndex(-1);
        buttonRef.current?.focus();
      } else if (event.key === "ArrowDown") {
        event.preventDefault();
        setHighlightedIndex((prev) => Math.min(prev + 1, options.length - 1));
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        setHighlightedIndex((prev) => Math.max(prev - 1, -1));
      } else if (event.key === "Enter" && highlightedIndex >= 0) {
        onChange(options[highlightedIndex].value);
        setIsOpen(false);
        setHighlightedIndex(-1);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, highlightedIndex, options, onChange]);

  const displayValue = options.find((opt) => opt.value === value)?.label || placeholder || label;

  return (
    <div className="animated-dropdown" ref={dropdownRef}>
      <button
        ref={buttonRef}
        className={`animated-dropdown-toggle ${isOpen ? "open" : ""}`}
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-label={ariaLabel}
        type="button"
      >
        <span className="dropdown-icon">{Icon}</span>
        <span className="dropdown-label">{displayValue}</span>
        <ChevronDown size={14} className={`dropdown-chevron ${isOpen ? "rotated" : ""}`} />
      </button>
      {isOpen && (
        <div className="animated-dropdown-menu" role="listbox" aria-label={ariaLabel}>
          {options.map((option, index) => (
            <button
              key={option.value}
              className={`animated-dropdown-item ${value === option.value ? "selected" : ""} ${highlightedIndex === index ? "highlighted" : ""}`}
              role="option"
              aria-selected={value === option.value}
              onClick={() => {
                onChange(option.value);
                setIsOpen(false);
                setHighlightedIndex(-1);
              }}
              onMouseEnter={() => setHighlightedIndex(index)}
              type="button"
            >
              {option.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function PasswordField({
  name = "password",
  autoComplete,
  required,
  minLength,
  placeholder,
  resetTrigger,
}: {
  name?: string;
  autoComplete?: string;
  required?: boolean;
  minLength?: number;
  placeholder?: string;
  resetTrigger?: string;
}) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    setVisible(false);
  }, [resetTrigger]);
  return (
    <div className="password-input-wrap">
      <input
        name={name}
        type={visible ? "text" : "password"}
        autoComplete={autoComplete}
        required={required}
        minLength={minLength}
        placeholder={placeholder}
      />
      <button
        type="button"
        className="password-toggle"
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
        title={visible ? "Hide password" : "Show password"}
        onClick={() => setVisible((prev) => !prev)}
      >
        {visible ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </div>
  );
}

function AuthScreen({ onSubmit, error, initialAdmin }: { onSubmit: (event: FormEvent<HTMLFormElement>, mode: "login" | "register") => void; error: string; initialAdmin: boolean }) {
  const [mode, setMode] = useState<"welcome" | "login" | "register">(initialAdmin ? "login" : "welcome");
  const [admin, setAdmin] = useState(initialAdmin);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (initialAdmin) {
      setAdmin(true);
      setMode("login");
    }
  }, [initialAdmin]);
  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false);
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [menuOpen]);
  const isRegister = mode === "register";
  const openLogin = (asAdmin: boolean) => { setMenuOpen(false); setAdmin(asAdmin); setMode("login"); };

  if (mode === "welcome") return <div className="public-home">
    <header className="public-nav">
      <a className="brand" href="#"><span className="brand-mark"><img src="/lasu_logo.jpg" alt="LASU ScholarMatch" /></span><span>Scholar<span className="brand-light">Match</span><small>LASU STUDENT PLATFORM</small></span></a>
      <div className="public-nav-right" ref={menuRef}>
        <nav className="public-desktop-links">
          <a href="#how-it-works">How it works</a>
          <a href="#features">Features</a>
        </nav>
        <button
          type="button"
          className={`public-hamburger ${menuOpen ? "open" : ""}`}
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          aria-expanded={menuOpen}
          aria-controls="home-nav-menu"
          onClick={() => setMenuOpen((prev) => !prev)}
        >
          <span className="hamburger-lines" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
        </button>
        <div id="home-nav-menu" className={`public-menu-dropdown ${menuOpen ? "open" : ""}`} role="menu" aria-hidden={!menuOpen}>
          <button type="button" role="menuitem" tabIndex={menuOpen ? 0 : -1} className="public-menu-item" onClick={() => openLogin(false)}>
            <UserRound size={17} />
            <span>Sign in</span>
          </button>
          <button type="button" role="menuitem" tabIndex={menuOpen ? 0 : -1} className="public-menu-item" onClick={() => openLogin(true)}>
            <ShieldCheck size={17} />
            <span>Admin Portal</span>
          </button>
          <button type="button" role="menuitem" tabIndex={menuOpen ? 0 : -1} className="button button-primary public-menu-cta" onClick={() => { setMenuOpen(false); setAdmin(false); setMode("register"); }}>
            <span>Get started</span>
            <ArrowRight size={16} />
          </button>
          <PWAInstallButton variant="menu" onAfterClick={() => setMenuOpen(false)} />
          <div className="public-menu-anchors">
            <a href="#how-it-works" tabIndex={menuOpen ? 0 : -1} onClick={() => setMenuOpen(false)}>How it works</a>
            <a href="#features" tabIndex={menuOpen ? 0 : -1} onClick={() => setMenuOpen(false)}>Features</a>
          </div>
        </div>
      </div>
    </header>
    <main>
      <section className="public-hero"><div className="public-hero-copy"><div className="eyebrow">YOUR NEXT OPPORTUNITY STARTS HERE</div><h1>Make your scholarship search feel <em>less like searching.</em></h1><p>A clearer way for LASU students to find opportunities that align with their studies, interests, and goals.</p><div className="public-hero-actions"><button className="button button-primary" onClick={() => setMode("register")}>Find my scholarships <ArrowRight size={16} /></button><PWAInstallButton variant="pill" /><a className="text-button" href="#how-it-works">See how it works <ArrowRight size={15} /></a></div><div className="hero-note"><ShieldCheck size={15} /> Verify scholarship details with providers before applying.</div></div>
        <div className="public-preview"><div className="preview-top"><span className="preview-dot" /><span className="preview-dot" /><span className="preview-dot" /><span className="preview-caption">PREVIEW</span></div><div className="preview-welcome">A more focused search<span>Built around your student profile</span></div><div className="preview-card"><div className="preview-badge"><img src="/lasu_logo.jpg" alt="LASU ScholarMatch" style={{width: 24, height: 24, borderRadius: 6}} /></div><div><strong>Featured opportunity</strong><small>Matched to your profile</small></div><b>Match</b></div><div className="preview-explanation"><Check size={14} /> Eligibility checks help identify missing profile information.</div><div className="preview-footer"><span>SCHOLARMATCH</span><span className="preview-tag">Top match</span></div></div>
      </section>
      <section className="public-benefits" id="features"><div><span className="benefit-icon"><UserRound size={18} /></span><strong>Made for your profile</strong><p>Match around your academic details, interests, and eligibility requirements.</p></div><div><span className="benefit-icon"><Compass size={18} /></span><strong>One place to explore</strong><p>Search and compare opportunities with clear requirements and deadlines.</p></div><div><span className="benefit-icon"><BookOpenCheck size={18} /></span><strong>Keep your next steps close</strong><p>Save potential matches and keep track of your application progress.</p></div></section>
      <section className="how-section" id="how-it-works"><div className="eyebrow">HOW IT WORKS</div><h2>A little more clarity, at every step.</h2><p className="how-intro">No promises of awards or mystery scores. Just a more organized way to explore.</p><div className="steps-grid"><div><span>01</span><strong>Build your profile</strong><p>Add the academic and interest details you choose to share.</p></div><div><span>02</span><strong>See potential matches</strong><p>Eligibility checks come first, with clear notes where details are missing.</p></div><div><span>03</span><strong>Plan your next move</strong><p>Save opportunities and track application progress in one workspace.</p></div></div></section>
      <section className="public-cta"><div><div className="eyebrow light-eyebrow">START WITH WHAT YOU KNOW</div><h2>Find a clearer path to your next opportunity.</h2><p>Build your student profile and explore a personalized scholarship directory.</p></div><button className="button button-white" onClick={() => setMode("register")}>Create your account <ArrowRight size={15} /></button></section>
    </main>
    <footer className="public-footer"><span>ScholarMatch · Scholarship discovery for LASU students</span><div><a href="#how-it-works">How it works</a><a href="#features">Features</a><button onClick={() => openLogin(false)}>Sign in</button><button onClick={() => openLogin(true)}>Admin</button></div><small>Verify scholarship details with providers before applying.</small></footer>
  </div>;

  return (
    <div className="auth-page">
      <div className="auth-brand"><div className="brand-mark"><img src="/lasu_logo.jpg" alt="LASU ScholarMatch" /></div><div><strong>ScholarMatch</strong><small>{admin ? "ADMIN PORTAL" : "FOR LASU STUDENTS"}</small></div></div>
      <div className="auth-card">
        <div className="eyebrow">{admin ? "ADMINISTRATOR SIGN IN" : "YOUR NEXT OPPORTUNITY STARTS HERE"}</div>
        <h1>{admin ? "Administrator sign in." : mode === "login" ? "Welcome back." : "Create your account."}</h1>
        <p className="auth-intro">{admin ? "Sign in with the administrator account to manage scholarships and review student activity." : "A thoughtful way to find scholarship opportunities that fit your journey."}</p>
        {error && <div role="alert" className="alert auth-alert">{error}</div>}
        <form className="auth-form" onSubmit={(event) => onSubmit(event, mode)}>
          <input type="hidden" name="portal" value={admin ? "admin" : "student"} />
          {isRegister && <label>Full name<input name="full_name" autoComplete="name" required minLength={2} placeholder="Ada Okafor" /></label>}
          <label>{admin ? "Administrator email" : "Student email"}<input name="email" type="email" autoComplete="email" required placeholder={admin ? "Enter administrator email" : "yomi@gmail.com"} /></label>
          <label>Password<PasswordField name="password" autoComplete={mode === "login" ? "current-password" : "new-password"} required placeholder={isRegister ? "At least 10 characters" : "Enter your password"} resetTrigger={`${mode}-${admin}`} /></label>
          <button type="submit" className="button button-primary auth-submit">{mode === "login" ? "Sign in" : "Create student account"}<ArrowRight size={16} /></button>
        </form>
        {!admin && <div className="auth-switch">{mode === "login" ? "New to ScholarMatch?" : "Already have an account?"}<button onClick={() => setMode(mode === "login" ? "register" : "login")}>{mode === "login" ? "Create account" : "Sign in"}</button></div>}
        <button className="back-home" onClick={() => { setAdmin(false); setMode("welcome"); }}>Back to home</button>
      </div>
      <p className="auth-disclaimer">ScholarMatch helps LASU students find and track scholarships. Verify listing details with providers before applying.</p>
      <div className="auth-decoration decor-one" /><div className="auth-decoration decor-two" />
    </div>
  );
}

function VerificationNotice({ email, onBackToLogin }: { email: string; onBackToLogin: () => void }) {
  const [resending, setResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(30);
  const [resendMessage, setResendMessage] = useState("");
  const [resendError, setResendError] = useState("");

  useEffect(() => {
    if (resendCooldown > 0) {
      const timer = setInterval(() => {
        setResendCooldown((c) => {
          if (c <= 1) {
            clearInterval(timer);
            return 0;
          }
          return c - 1;
        });
      }, 1000);
      return () => clearInterval(timer);
    }
  }, [resendCooldown]);

  const handleResend = async () => {
    if (resending || resendCooldown > 0) return;
    setResending(true);
    setResendError("");
    setResendMessage("");
    try {
      const res = await resendVerificationEmail(email);
      setResendCooldown(30);
      setResendMessage(res.message || "Verification email sent! Please check your inbox and spam folder.");
    } catch (reason) {
      setResendError(reason instanceof Error ? reason.message : "Could not send verification email. Please try again.");
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="verification-page">
      <div className="verification-card">
        <div className="verification-icon success"><CheckCircle size={48} /></div>
        <h1>Check Your Email</h1>
        <p className="verification-message">
          We've sent a <strong>welcome email</strong> and a <strong>confirmation link</strong> from <strong>LASU ScholarMatch</strong> to <strong>{email}</strong>.
          Please check your Inbox as well as your <strong>Spam, Junk, or Promotions</strong> folder and click the confirmation link to open your dashboard.
        </p>
        <div className="verification-details">
          <p>The verification link expires in <strong>24 hours</strong> and can only be used once.</p>
          <p>Still don't see it after a minute? Request a fresh confirmation email below.</p>
        </div>
        <div className="verification-actions">
          <button
            className="button button-primary"
            onClick={handleResend}
            disabled={resending || resendCooldown > 0}
          >
            {resending ? (
              <>Sending... <Loader2 size={16} /></>
            ) : resendCooldown > 0 ? (
              <>Resend in {resendCooldown}s <ArrowRight size={14} /></>
            ) : (
              <>Resend Verification Email <ArrowRight size={14} /></>
            )}
          </button>
          <button className="button button-outline" onClick={onBackToLogin}>
            Back to Sign In
          </button>
          {resendMessage && <p className="verification-success">{resendMessage}</p>}
          {resendError && <p className="verification-error">{resendError}</p>}
        </div>
        <p className="verification-note">
          If you didn't create this account, you can safely ignore this email.
        </p>
      </div>
    </div>
  );
}

function VerificationSuccess() {
  return (
    <div className="verification-page">
      <div className="verification-card">
        <div className="verification-icon success"><CheckCircle size={48} /></div>
        <h1>Email Verified Successfully!</h1>
        <p className="verification-message">
          Congratulations! Your email address has been successfully verified.
          Your LASU ScholarMatch account is now activated.
        </p>
        <div className="verification-details">
          <p>You can now explore scholarship opportunities tailored to your academic profile.</p>
        </div>
        <div className="verification-actions">
          <button className="button button-primary" onClick={() => window.location.href = "/"}>
            Continue to Login <ArrowRight size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}

function VerificationError({ message }: { message: string }) {
  return (
    <div className="verification-page">
      <div className="verification-card">
        <div className="verification-icon error"><AlertCircle size={48} /></div>
        <h1>Verification Failed</h1>
        <p className="verification-message error-message">{message}</p>
        <div className="verification-details">
          <p>This verification link may be invalid, expired, or has already been used.</p>
          <p>Please request a new verification email to continue.</p>
        </div>
        <div className="verification-actions">
          <button className="button button-primary" onClick={() => window.location.href = "/"}>
            Back to Home <ArrowRight size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}

function LinkDetector({ profile }: { profile: Profile }) {
  const [url, setUrl] = useState("");
  const [result, setResult] = useState<DetectResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const detect = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!url.trim()) return;
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const response = await api<DetectResult>("/scholarships/detect", {
        method: "POST", body: JSON.stringify({ url: url.trim() }),
      });
      setResult(response);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not analyse that link.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="link-detector">
      <div className="ld-head"><span className="ld-icon"><i className="fa-solid fa-graduation-cap" style={{fontSize: 16}} /></span><div><strong>Check a scholarship link</strong><p>Paste a link and we'll match it against your profile.</p></div></div>
      <form className="ld-form" onSubmit={detect}>
        <div className="search-field"><Search size={16} /><input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://example.com/scholarship" aria-label="Scholarship link" /></div>
        <button className="button button-primary" disabled={busy}>{busy ? "Checking..." : "Check link"}<ArrowRight size={15} /></button>
      </form>
      {error && <div role="alert" className="alert">{error}</div>}
      {result && (
        <div className={`ld-result ${result.matched ? "matched" : "general"}`}>
          <div className="ld-badge">{result.matched ? <Check size={13} /> : <AlertCircle size={13} />} {result.matched ? "Matched to your profile" : "General recommendation"}</div>
          <strong className="ld-name">{result.scholarship.name}</strong>
          <span className="ld-provider">{result.scholarship.provider} · {result.scholarship.award_amount}</span>
          <p className="ld-desc">{result.scholarship.description}</p>
          {result.matching_criteria.length > 0 && <div className="ld-tags">{result.matching_criteria.map((item) => <span key={item}>{item}</span>)}</div>}
          <p className="ld-explain">{result.explanation}</p>
          {result.scholarship.application_url && <a className="text-button" href={result.scholarship.application_url} target="_blank" rel="noreferrer">Open original link <ArrowRight size={14} /></a>}
        </div>
      )}
      {!result && !error && profile.missing_recommendation_fields.length > 0 && (
        <p className="ld-hint">Tip: complete your profile ({profile.missing_recommendation_fields.join(", ")}) for sharper matches.</p>
      )}
    </div>
  );
}

function StudentView(props: {
  tab: Tab; setTab: (tab: Tab) => void; profile: Profile; recommendations: Scholarship[];
  scholarships: Scholarship[]; scholarshipTotal: number; scholarshipPage: number; onPageChange: (page: number) => void;
  saved: Scholarship[]; applications: Application[];
  savedIds: Set<number>; trackedIds: Set<number>; search: string; setSearch: (value: string) => void;
  category: string; setCategory: (value: string) => void; country: string; setCountry: (value: string) => void;
  sort: string; setSort: (value: string) => void;
  onProfileSave: (event: FormEvent<HTMLFormElement>) => void;
  onSave: (item: Scholarship, isSaved: boolean) => void;
  onTrack: (item: Scholarship) => Promise<boolean>;
  onStatus: (application: Application, status: string) => void;
}) {
  const { tab, setTab, profile, recommendations, scholarships, scholarshipTotal, scholarshipPage, onPageChange, saved, applications, savedIds, trackedIds } = props;
  const pageSize = 24;
  const showingRecommendations = props.sort === "relevance" && !props.search.trim() && !props.category && !props.country && recommendations.length > 0;
  const totalCount = showingRecommendations ? recommendations.length : scholarshipTotal;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(scholarshipPage, totalPages);
  const visibleScholarships = showingRecommendations
    ? recommendations.slice((safePage - 1) * pageSize, safePage * pageSize)
    : scholarships;
  const [dismissedPrompt, setDismissedPrompt] = useState(false);

  if (tab === "profile") return <ProfilePage profile={profile} onSave={props.onProfileSave} />;
  if (tab === "discover" || tab === "saved") {
    const items = tab === "saved" ? saved : visibleScholarships;
    return <section className="page-content">
      {!dismissedPrompt && <ProfileCompletionPrompt profile={profile} onDismiss={() => setDismissedPrompt(true)} onComplete={() => { setTab("profile"); setDismissedPrompt(true); }} />}
      <PageHeading eyebrow="SCHOLARSHIP DIRECTORY" title={tab === "saved" ? "Your saved list" : "Find your next opportunity"} description={tab === "saved" ? "Keep promising opportunities close while you prepare." : "Explore opportunities and discover the ones that fit your student profile."} />
      {tab === "discover" && <LinkDetector profile={profile} />}{tab === "discover" && (
        <>
          <div className="filter-bar">
            <div className="search-field">
              <Search size={17} />
              <input
                value={props.search}
                onChange={(event) => props.setSearch(event.target.value)}
                placeholder="Search scholarships, providers..."
                aria-label="Search scholarships"
              />
            </div>
            <AnimatedDropdown
              label="All categories"
              value={props.category}
              onChange={props.setCategory}
              options={[
                { value: "", label: "All categories" },
                { value: "Merit-based", label: "Merit-based" },
                { value: "Need-based", label: "Need-based" },
                { value: "Government", label: "Government" },
                { value: "Corporate", label: "Corporate" },
                { value: "University", label: "University" },
                { value: "Research", label: "Research" },
              ]}
              icon={<SlidersHorizontal size={15} />}
              ariaLabel="Filter by category"
            />
            <AnimatedDropdown
              label="All countries"
              value={props.country}
              onChange={props.setCountry}
              options={[
                { value: "", label: "All countries" },
                { value: "Nigeria", label: "Nigeria" },
                { value: "USA", label: "USA" },
                { value: "UK", label: "UK" },
                { value: "Germany", label: "Germany" },
                { value: "Canada", label: "Canada" },
                { value: "Australia", label: "Australia" },
                { value: "Europe", label: "Europe" },
                { value: "Japan", label: "Japan" },
                { value: "Africa (Continental)", label: "Africa (Continental)" },
                { value: "Multiple (Global)", label: "Multiple (Global)" },
              ]}
              icon={<SlidersHorizontal size={15} />}
              ariaLabel="Filter by country"
            />
            <AnimatedDropdown
              label={profile.recommendations_ready ? "Recommended" : "All scholarships"}
              value={props.sort}
              onChange={props.setSort}
              options={[
                { value: "relevance", label: profile.recommendations_ready ? "Recommended" : "All scholarships" },
                { value: "directory", label: "Full directory" },
                { value: "deadline", label: "Closing soon" },
                { value: "award", label: "Award amount" },
              ]}
              icon={<ArrowDownUp size={15} />}
              ariaLabel="Sort scholarships"
            />
          </div>
          <div style={{display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 14, fontSize: 14, color: "var(--muted)"}}>
            <span>
              {showingRecommendations
                ? `Showing ${recommendations.length} tailored recommendations (${scholarshipTotal} total in directory)`
                : `${scholarshipTotal} scholarship${scholarshipTotal === 1 ? "" : "s"} found · Page ${safePage} of ${totalPages}`}
            </span>
            {showingRecommendations && scholarshipTotal > recommendations.length && (
              <button className="text-button" onClick={() => props.setSort("directory")}>
                Browse all {scholarshipTotal} scholarships <ArrowRight size={14} />
              </button>
            )}
          </div>
        </>
      )}
      {items.length ? <div className="scholarship-grid">{items.map((item) => <ScholarshipCard key={item.id} item={item} saved={savedIds.has(item.id)} tracked={trackedIds.has(item.id)} onSave={() => props.onSave(item, savedIds.has(item.id))} onTrack={() => props.onTrack(item)} onViewApplications={() => setTab("applications")} />)}</div> : <EmptyState title={tab === "saved" ? "Nothing saved just yet" : "No scholarships found"} copy={tab === "saved" ? "Save a scholarship to keep it handy." : "Try adjusting your search or filters."} action={tab === "saved" ? <button className="text-button" onClick={() => setTab("discover")}>Explore scholarships <ArrowRight size={14} /></button> : undefined} />}
      {tab === "discover" && totalPages > 1 && (
        <div style={{display: "flex", justifyContent: "center", alignItems: "center", flexWrap: "wrap", gap: 12, marginTop: 22}}>
          <button
            className="button button-outline"
            disabled={safePage <= 1}
            onClick={() => { onPageChange(safePage - 1); window.scrollTo({ top: 0, behavior: "smooth" }); }}
          >
            Previous
          </button>
          <span style={{fontSize: 14, color: "var(--muted)"}}>
            Page {safePage} of {totalPages} ({totalCount} scholarships)
          </span>
          <button
            className="button button-outline"
            disabled={safePage >= totalPages}
            onClick={() => { onPageChange(safePage + 1); window.scrollTo({ top: 0, behavior: "smooth" }); }}
          >
            Next
          </button>
        </div>
      )}
    </section>;
  }
  if (tab === "applications") return <section className="page-content"><PageHeading eyebrow="APPLICATION TRACKER" title="Your applications" description="Keep each opportunity moving with clear next steps." />{applications.length ? <div className="application-list">{applications.map((application) => <article key={application.id} className="application-row"><div className="scholarship-icon"><BookOpenCheck size={19} /></div><div className="application-main"><strong>{application.scholarship.name}</strong><span>{application.scholarship.provider} · Deadline {formatDate(application.scholarship.application_deadline)}</span></div><select aria-label={`Update status for ${application.scholarship.name}`} value={application.application_status} onChange={(event) => props.onStatus(application, event.target.value)}>{["planning", "in_progress", "submitted", "awarded", "not_selected"].map((status) => <option key={status} value={status}>{status.replace("_", " ")}</option>)}</select></article>)}</div> : <EmptyState title="Your tracker is ready" copy="Start tracking an application from any scholarship card." action={<button className="text-button" onClick={() => setTab("discover")}>Browse opportunities <ArrowRight size={14} /></button>} />}</section>;
  return <Overview profile={profile} recommendations={recommendations} savedCount={saved.length} applicationCount={applications.length} setTab={setTab} onSave={props.onSave} savedIds={savedIds} trackedIds={trackedIds} onTrack={props.onTrack} />;
}

function Overview({ profile, recommendations, savedCount, applicationCount, setTab, onSave, savedIds, trackedIds, onTrack }: {
  profile: Profile; recommendations: Scholarship[]; savedCount: number; applicationCount: number;
  setTab: (tab: Tab) => void; onSave: (item: Scholarship, saved: boolean) => void;
  savedIds: Set<number>; trackedIds: Set<number>; onTrack: (item: Scholarship) => Promise<boolean>;
}) {
  const firstName = profile.full_name.split(" ")[0] || "there";
  const [dismissedPrompt, setDismissedPrompt] = useState(false);

  // Countries with most scholarships
  const countryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    recommendations.forEach((item) => {
      if (item.country) counts[item.country] = (counts[item.country] || 0) + 1;
    });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 6);
  }, [recommendations]);

  // Upcoming deadlines (next 30 days)
  const upcomingDeadlines = useMemo(() => {
    const now = new Date();
    const thirtyDays = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    return recommendations
      .filter((item) => item.application_deadline)
      .map((item) => ({ ...item, deadline: new Date(item.application_deadline!) }))
      .filter((item) => item.deadline >= now && item.deadline <= thirtyDays)
      .sort((a, b) => a.deadline.getTime() - b.deadline.getTime())
      .slice(0, 5);
  }, [recommendations]);

  // Categories with counts
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    recommendations.forEach((item) => {
      counts[item.category] = (counts[item.category] || 0) + 1;
    });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [recommendations]);

  return <section className="page-content">
    {!dismissedPrompt && <ProfileCompletionPrompt profile={profile} onDismiss={() => setDismissedPrompt(true)} onComplete={() => { setTab("profile"); setDismissedPrompt(true); }} />}
    <div className="welcome-panel"><div className="welcome-copy"><div className="eyebrow light-eyebrow">YOUR SCHOLARSHIP SPACE</div><h1>Good to see you, {firstName}.</h1><p>Your next opportunity could be closer than you think. Here's what we found for you.</p><button className="button button-white" onClick={() => setTab("discover")}>Explore scholarships <ArrowRight size={16} /></button></div><div className="welcome-art" aria-hidden="true"><div className="art-ring ring-a" /><div className="art-ring ring-b" /><div className="art-cap"><GraduationCap size={82} strokeWidth={1.2} /></div><div className="art-spark spark-a">✦</div><div className="art-spark spark-b">✳</div></div></div>
    <div className="stat-grid"><StatCard icon={<i className="fa-solid fa-graduation-cap" style={{fontSize: 18}} />} label="Potential matches" value={recommendations.length} note="Based on your profile" tint="green" /><StatCard icon={<Bookmark size={18} />} label="Saved scholarships" value={savedCount} note="Ready when you are" tint="amber" /><StatCard icon={<BookOpenCheck size={18} />} label="Applications tracked" value={applicationCount} note="Keep your momentum" tint="blue" /><StatCard icon={<UserRound size={18} />} label="Profile strength" value={`${profile.profile_completion}%`} note="A richer profile, better matches" tint="lilac" /></div>

    <div className="section-title-row"><div><div className="eyebrow">CURATED FOR YOU</div><h2>Your top matches</h2></div><button className="text-button" onClick={() => setTab("discover")}>View all matches <ArrowRight size={15} /></button></div>
    {recommendations.length ? <div className="scholarship-grid">{recommendations.slice(0, 3).map((item) => <ScholarshipCard key={item.id} item={item} saved={savedIds.has(item.id)} tracked={trackedIds.has(item.id)} onSave={() => onSave(item, savedIds.has(item.id))} onTrack={() => onTrack(item)} onViewApplications={() => setTab("applications")} />)}</div> : <EmptyState title="Let's find your matches" copy={profile.missing_recommendation_fields.length ? `Recommendations are paused until you add ${profile.missing_recommendation_fields.join(", ")} to your profile.` : "No verified scholarships match your profile right now."} action={profile.missing_recommendation_fields.length ? <button className="button button-primary" onClick={() => setTab("profile")}>Complete your profile <ArrowRight size={15} /></button> : undefined} />}

    {categoryCounts.length > 0 && (
      <div className="section-title-row"><div><div className="eyebrow">BY CATEGORY</div><h2>Scholarship types available</h2></div></div>
    )}
    {categoryCounts.length > 0 && (
      <div className="category-grid">
        {categoryCounts.map(([cat, count]) => (
          <article key={cat} className="category-card">
            <div className="category-card-icon">
              <span className={`category-pill ${cat.toLowerCase().replace(/[^a-z]+/g, "-")}`}>{cat}</span>
            </div>
            <div className="category-card-info">
              <strong>{count} opportunit{count === 1 ? "y" : "ies"}</strong>
              <span>{cat} scholarships</span>
            </div>
            <button className="text-button" onClick={() => { setTab("discover"); }}>View <ArrowRight size={13} /></button>
          </article>
        ))}
      </div>
    )}

    {countryCounts.length > 0 && (
      <div className="section-title-row"><div><div className="eyebrow">POPULAR DESTINATIONS</div><h2>Top countries with opportunities</h2></div><button className="text-button" onClick={() => setTab("discover")}>Explore by country <ArrowRight size={15} /></button></div>
    )}
    {countryCounts.length > 0 && (
      <div className="country-grid">
        {countryCounts.map(([country, count]) => (
          <article key={country} className="country-card">
            <div className="country-flag">{country.slice(0, 2).toUpperCase()}</div>
            <div className="country-info">
              <strong>{country}</strong>
              <span>{count} scholarship{count !== 1 ? "s" : ""}</span>
            </div>
            <button className="text-button" onClick={() => { setTab("discover"); }}>Browse <ArrowRight size={13} /></button>
          </article>
        ))}
      </div>
    )}

    {upcomingDeadlines.length > 0 && (
      <div className="section-title-row"><div><div className="eyebrow">CLOSING SOON</div><h2>Deadlines approaching</h2></div><button className="text-button" onClick={() => { setTab("discover"); }}>View all deadlines <ArrowRight size={15} /></button></div>
    )}
    {upcomingDeadlines.length > 0 && (
      <div className="deadline-list">
        {upcomingDeadlines.map((item) => (
          <article key={item.id} className="deadline-item">
            <div className="deadline-content">
              <span className={`category-pill ${item.category.toLowerCase().replace(/[^a-z]+/g, "-")}`}>{item.category}</span>
              <div className="deadline-info">
                <strong>{item.name}</strong>
                <span>{item.provider}</span>
              </div>
            </div>
            <div className="deadline-date">
              <span className="days-left">{Math.ceil((item.deadline.getTime() - Date.now()) / (1000 * 60 * 60 * 24))} days</span>
              <span className="deadline-label">until {formatDate(item.application_deadline)}</span>
            </div>
            <button className="button button-outline" onClick={() => setTab("discover")}>View <ArrowRight size={13} /></button>
          </article>
        ))}
      </div>
    )}

    <div className="section-title-row"><div><div className="eyebrow">QUICK ACTIONS</div><h2>What would you like to do next?</h2></div></div>
    <div className="quick-actions">
      <button className="action-card" onClick={() => setTab("discover")}>
        <div className="action-icon"><Compass size={22} /></div>
        <strong>Explore all scholarships</strong>
        <span>Browse the full directory with filters</span>
      </button>
      <button className="action-card" onClick={() => setTab("saved")}>
        <div className="action-icon"><Bookmark size={22} /></div>
        <strong>Review saved scholarships</strong>
        <span>{savedCount} saved · Ready to apply</span>
      </button>
      <button className="action-card" onClick={() => setTab("applications")}>
        <div className="action-icon"><BookOpenCheck size={22} /></div>
        <strong>Track your applications</strong>
        <span>{applicationCount} in progress</span>
      </button>
      <button className="action-card" onClick={() => setTab("profile")}>
        <div className="action-icon"><UserRound size={22} /></div>
        <strong>Complete your profile</strong>
        <span>{profile.profile_completion}% complete · {profile.missing_recommendation_fields.length} fields needed</span>
      </button>
    </div>

    <div className="notice-strip"><span className="notice-icon"><ShieldCheck size={18} /></span><p><strong>A note on opportunity listings</strong> Listings are reviewed before being published. Verify eligibility and details with providers before sharing personal information or applying.</p><button aria-label="Dismiss notice" onClick={(event) => event.currentTarget.parentElement?.remove()}><X size={16} /></button></div>
  </section>;
}

function ScholarshipCard({ item, saved, tracked, onSave, onTrack, onViewApplications }: { item: Scholarship; saved: boolean; tracked: boolean; onSave: () => void; onTrack: () => Promise<boolean>; onViewApplications?: () => void }) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  return <>
    <article className="scholarship-card">
      <div className="sc-rail">
        <div className={`provider-mark sc-logo ${item.logo_url && !logoFailed ? "has-logo" : ""}`}>
          {item.logo_url && !logoFailed
            ? <img src={item.logo_url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setLogoFailed(true)} />
            : item.provider.slice(0, 1).toUpperCase()}
        </div>
        <button className={`save-button ${saved ? "is-saved" : ""}`} onClick={onSave} aria-label={saved ? "Remove saved scholarship" : "Save scholarship"} title={saved ? "Remove from saved" : "Save scholarship"}>{saved ? <Check size={16} /> : <Bookmark size={16} />}</button>
      </div>
      <div className="sc-body">
        <div className="sc-badges">
          <span className={`category-pill ${item.category.toLowerCase().replace(/[^a-z]+/g, "-")}`}>{item.category}</span>
          {item.country && <span className="country-pill"><MapPin size={11} />{item.country}</span>}
          {item.verification_status === "verified" && <span className="verified-pill"><ShieldCheck size={12} /> Verified</span>}
        </div>
        <h3>{item.name}</h3>
        <span className="sc-provider">{item.provider}</span>
        <p className="scholarship-description">{item.description}</p>
        <div className="sc-chips">
          <span className="funding-pill"><GraduationCap size={13} />{item.funding_type}</span>
          {item.minimum_cgpa !== null && <span className="minimum-cgpa">Min. CGPA <strong>{item.minimum_cgpa}</strong></span>}
        </div>
        {item.relevance_score !== undefined && <div className="match-block"><div className="match-label"><span><Sparkles size={13} /> {item.eligibility_status === "potential" ? "Potential match" : "Profile match"}</span><strong>{Math.round(item.relevance_score)}<small>%</small></strong></div><div className="match-track"><i style={{ width: `${item.relevance_score}%` }} /></div><p>{item.explanation}</p></div>}
        {item.verification_status !== "verified" && <div className="unverified-record"><span /> UNVERIFIED LISTING</div>}
        {item.missing_requirements && item.missing_requirements.length > 0 && <div className="missing-requirements"><AlertCircle size={12} /><span>Complete your profile for better matching: {item.missing_requirements.join(", ")}</span></div>}
      </div>
      <div className="sc-side">
        <div className="sc-fact sc-award"><span className="card-detail-label">Award</span><strong title={item.award_amount}>{item.award_amount}</strong></div>
        <div className="sc-fact sc-deadline"><span className="card-detail-label"><CalendarDays size={13} /> Deadline</span><strong>{formatDate(item.application_deadline)}</strong></div>
        {item.application_url && <a className="button button-primary sc-apply-btn" href={item.application_url} target="_blank" rel="noopener noreferrer">Apply now <ArrowRight size={14} /></a>}
        <div className="card-actions"><button className="button button-outline" onClick={() => setDetailsOpen(true)}>View details <ArrowRight size={14} /></button><TrackButton tracked={tracked} onTrack={onTrack} onViewApplications={onViewApplications} /></div>
      </div>
    </article>
    {detailsOpen && <div className="modal-scrim" role="presentation" onClick={() => setDetailsOpen(false)}><section className="details-modal" role="dialog" aria-modal="true" aria-labelledby={`scholarship-title-${item.id}`} onClick={(event) => event.stopPropagation()}>
      <button className="modal-close" aria-label="Close scholarship details" onClick={() => setDetailsOpen(false)}><X size={18} /></button>
      <span className={`category-pill ${item.category.toLowerCase().replace(/[^a-z]+/g, "-")}`}>{item.category}</span><div className="provider-row modal-provider"><div className="provider-mark">{item.provider.slice(0, 1).toUpperCase()}</div><span>{item.provider}</span></div>
      <h2 id={`scholarship-title-${item.id}`}>{item.name}</h2><p className="modal-description">{item.description}</p>
      {item.verification_status !== "verified" && <div className="unverified-record"><span /> UNVERIFIED LISTING</div>}
      {item.relevance_score !== undefined && <div className="modal-match"><strong>{item.eligibility_status === "potential" ? "Potential match" : "Why this is recommended"}</strong><p>{item.explanation}</p>{item.missing_requirements && item.missing_requirements.length > 0 && <span>Still needed: {item.missing_requirements.join(", ")}</span>}</div>}
      <div className="modal-facts"><div><span>AWARD</span><strong>{item.award_amount}</strong></div><div><span>DEADLINE</span><strong>{formatDate(item.application_deadline)}</strong></div><div><span>FUNDING</span><strong>{item.funding_type}</strong></div><div><span>MINIMUM CGPA</span><strong>{item.minimum_cgpa ?? "Not specified"}</strong></div>{item.country && <div><span>COUNTRY</span><strong>{item.country}</strong></div>}</div>
      <div className="modal-eligibility"><strong>Eligibility</strong>{item.eligible_faculties.length > 0 && <p>Faculties: {item.eligible_faculties.join(", ")}</p>}{item.eligible_departments.length > 0 && <p>Departments: {item.eligible_departments.join(", ")}</p>}{item.eligible_levels.length > 0 && <p>Academic levels: {item.eligible_levels.join(", ")}</p>}{item.financial_need_requirement && <p>Financial need: {item.financial_need_requirement}</p>}{item.other_requirements?.map((requirement) => <p key={requirement}>{requirement}</p>)}{item.required_documents.length > 0 && <p>Documents: {item.required_documents.join(", ")}</p>}{item.eligible_faculties.length === 0 && item.eligible_departments.length === 0 && item.eligible_levels.length === 0 && !item.financial_need_requirement && !item.other_requirements?.length && <p>Specific eligibility details have not been provided.</p>}</div>
      <div className="modal-actions">{item.application_url ? <a className="button button-primary" href={item.application_url} target="_blank" rel="noreferrer">Apply on official website <ArrowRight size={14} /></a> : <button className="button button-primary" onClick={() => { if (!tracked) onTrack(); else onViewApplications?.(); }}>{tracked ? "Application tracked" : "Track application"} <BookOpenCheck size={14} /></button>}<button className="button button-outline" onClick={onSave}>{saved ? "Remove saved" : "Save scholarship"} <Bookmark size={14} /></button></div>
      <p className="modal-disclaimer">Verify this opportunity with its provider before applying. A match score is a relevance indicator, not a probability of receiving an award.</p>
    </section></div>}
  </>;
}

function ProfilePage({ profile, onSave }: { profile: Profile; onSave: (event: FormEvent<HTMLFormElement>) => void }) {
  const [editing, setEditing] = useState(false);
  const [formValues, setFormValues] = useState({
    academic_level: profile.academic_level ?? "",
    financial_need_category: profile.financial_need_category ?? "",
  });
  const [prefs, setPrefs] = useState<{
    email_notifications_enabled: boolean;
    inactivity_reminders_enabled: boolean;
    scholarship_alerts_enabled: boolean;
  }>({
    email_notifications_enabled: true,
    inactivity_reminders_enabled: true,
    scholarship_alerts_enabled: true,
  });

  useEffect(() => {
    api<typeof prefs>("/students/notification-preferences").then(setPrefs).catch(() => {});
  }, []);

  const handleProfileChange = (field: string, value: string) => {
    setFormValues((prev) => ({ ...prev, [field]: value }));
  };

  const fieldImpact: Record<string, "high" | "medium" | "low"> = {
    faculty: "high", department: "high", academic_level: "high", cgpa: "high",
    financial_need_category: "medium", scholarship_interests: "medium", achievements: "low",
  };

  const FieldLabel = ({ name, children }: { name: string; children: React.ReactNode }) => (
    <label>
      <div className="field-label-row">
        {children}
        <span className={`impact-badge ${fieldImpact[name] ?? "low"}`}>
          {fieldImpact[name] === "high" ? "High impact" : fieldImpact[name] === "medium" ? "Medium impact" : "Low impact"}
        </span>
      </div>
    </label>
  );

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await onSave(event);
    setEditing(false);
  };

  const handlePrefChange = async (key: keyof typeof prefs, value: boolean) => {
    setPrefs((p) => ({ ...p, [key]: value }));
    try {
      await api("/students/notification-preferences", {
        method: "PUT",
        body: JSON.stringify({ [key]: value }),
      });
    } catch (reason) {
      setPrefs((p) => ({ ...p, [key]: !value }));
    }
  };

  const initial = profile.full_name.slice(0, 1).toUpperCase() || "?";
  const interests = profile.scholarship_interests ?? [];
  const achievements = profile.achievements ?? [];
  const needLabel = profile.financial_need_category
    ? profile.financial_need_category.charAt(0).toUpperCase() + profile.financial_need_category.slice(1)
    : null;

  const details: { label: string; value: string | null; icon: React.ReactNode }[] = [
    { label: "Full name", value: profile.full_name, icon: <UserRound size={15} /> },
    { label: "Email address", value: profile.email, icon: <UserRound size={15} /> },
    { label: "Matric number", value: profile.matric_number, icon: <Hash size={15} /> },
    { label: "Faculty", value: profile.faculty, icon: <Building2 size={15} /> },
    { label: "Department", value: profile.department, icon: <BookOpenCheck size={15} /> },
    { label: "Academic level", value: profile.academic_level, icon: <Layers size={15} /> },
    { label: "CGPA", value: profile.cgpa != null ? String(profile.cgpa) : null, icon: <TrendingUp size={15} /> },
    { label: "Financial need", value: needLabel, icon: <Wallet size={15} /> },
  ];

  return (
    <section className="page-content profile-page">
      <PageHeading eyebrow="MY PROFILE" title="Your student profile" description="Everything you have shared, in one place. Keep it current for the most relevant matches." />
      <div className="profile-hero">
        <div className="profile-hero-main">
          <div className="profile-avatar profile-avatar-lg">{initial}</div>
          <div className="profile-hero-copy">
            <h2>{profile.full_name}</h2>
            <span className="profile-hero-email">{profile.email}</span>
            <div className="profile-hero-tags">
              {profile.matric_number && <span className="profile-tag"><Hash size={12} />{profile.matric_number}</span>}
              {profile.faculty && <span className="profile-tag"><Building2 size={12} />{profile.faculty}</span>}
              {profile.department && <span className="profile-tag"><BookOpenCheck size={12} />{profile.department}</span>}
              {profile.academic_level && <span className="profile-tag"><Layers size={12} />Level {profile.academic_level}</span>}
              {profile.cgpa != null && <span className="profile-tag"><TrendingUp size={12} />CGPA {profile.cgpa}</span>}
            </div>
          </div>
        </div>
        <div className="profile-hero-side">
          <div className="profile-ring" style={{ background: `conic-gradient(var(--green) ${profile.profile_completion}%, #e6ede7 0)` }}>
            <div className="profile-ring-inner"><strong>{profile.profile_completion}%</strong><span>complete</span></div>
          </div>
          <button className="button button-primary" onClick={() => setEditing((value) => !value)}>
            {editing ? "Close editor" : "Edit profile"} <Pencil size={14} />
          </button>
        </div>
      </div>

      {editing ? (
        <form className="profile-form" onSubmit={handleSubmit}>
          <div className="form-section-title"><h2>Academic details</h2><span>Required for recommendations</span></div>
          <div className="form-grid academic-details-grid">
            <label>Full name<input name="full_name" defaultValue={profile.full_name} required minLength={2} /></label>
            <label>Matric number <span className="optional">(optional)</span><input name="matric_number" defaultValue={profile.matric_number ?? ""} placeholder="Your student ID" /></label>
            <FieldLabel name="faculty">Faculty<input name="faculty" defaultValue={profile.faculty ?? ""} placeholder="e.g. Science" /></FieldLabel>
            <FieldLabel name="department">Department<input name="department" defaultValue={profile.department ?? ""} placeholder="e.g. Computer Science" /></FieldLabel>
            <FieldLabel name="academic_level">
              <AnimatedDropdown
                label="Academic level"
                value={formValues.academic_level}
                onChange={(v) => handleProfileChange("academic_level", v)}
                options={[
                  { value: "", label: "Choose level" },
                  { value: "100", label: "100 Level" },
                  { value: "200", label: "200 Level" },
                  { value: "300", label: "300 Level" },
                  { value: "400", label: "400 Level" },
                  { value: "500", label: "500 Level" },
                  { value: "600", label: "600 Level" },
                  { value: "Postgraduate", label: "Postgraduate" },
                ]}
                icon={<GraduationCap size={16} />}
                ariaLabel="Select academic level"
              />
              <input type="hidden" name="academic_level" value={formValues.academic_level} />
            </FieldLabel>
            <FieldLabel name="cgpa">CGPA (0 - 5)<input name="cgpa" type="number" step="0.01" min="0" max="5" defaultValue={profile.cgpa ?? ""} placeholder="e.g. 3.75" /></FieldLabel>
            <FieldLabel name="financial_need_category">
              <AnimatedDropdown
                label="Financial need category"
                value={formValues.financial_need_category}
                onChange={(v) => handleProfileChange("financial_need_category", v)}
                options={[
                  { value: "", label: "Prefer not to say / unknown" },
                  { value: "low", label: "Low" },
                  { value: "moderate", label: "Moderate" },
                  { value: "high", label: "High" },
                ]}
                icon={<Wallet size={16} />}
                ariaLabel="Select financial need category"
              />
              <input type="hidden" name="financial_need_category" value={formValues.financial_need_category} />
            </FieldLabel>
          </div>
          <div className="form-section-title interests-title"><h2>Interests and achievements</h2><span>At least one interest is required for recommendations</span></div>
          <FieldLabel name="scholarship_interests">Scholarship interests<input name="scholarship_interests" defaultValue={interests.join(", ")} placeholder="Technology, research, leadership" /><small>Enter at least one topic, separated by commas.</small></FieldLabel>
          <FieldLabel name="achievements">Achievements<textarea name="achievements" rows={3} defaultValue={achievements.join("\n")} placeholder="Academic, community, or extracurricular achievements" /><small>One item per line. Do not include sensitive personal information.</small></FieldLabel>
          <div className="form-submit"><span>Changes save when you submit</span><button className="button button-primary" type="submit">Save profile <ArrowRight size={14} /></button></div>
        </form>
      ) : (
        <>
          <div className="profile-detail-grid">
            <article className="profile-detail-card profile-detail-wide">
              <h3><GraduationCap size={17} /> Academic & personal details</h3>
              <dl className="detail-list">
                {details.map((row) => (
                  <div className="detail-row" key={row.label}>
                    <span className="detail-icon">{row.icon}</span>
                    <span className="detail-label">{row.label}</span>
                    <span className={`detail-value ${row.value ? "" : "is-empty"}`}>{row.value || "Not provided"}</span>
                  </div>
                ))}
              </dl>
            </article>
            <article className="profile-detail-card">
              <h3><i className="fa-solid fa-graduation-cap" style={{fontSize: 17}} /> Scholarship interests</h3>
              {interests.length ? (
                <div className="interest-chips">{interests.map((interest) => <span key={interest} className="interest-chip">{interest}</span>)}</div>
              ) : <p className="muted-copy">No interests added yet.</p>}
            </article>
            <article className="profile-detail-card">
              <h3><Check size={17} /> Achievements</h3>
              {achievements.length ? (
                <ul className="achievement-list">{achievements.map((achievement, index) => <li key={index}>{achievement}</li>)}</ul>
              ) : <p className="muted-copy">No achievements added yet.</p>}
            </article>
          </div>

          <div className="form-section-title interests-title"><h2>Notification Preferences</h2><span>Control which emails you receive from LASU ScholarMatch</span></div>
          <div className="prefs-grid">
            <article className="pref-card">
              <div className="pref-icon"><Mail size={20} /></div>
              <div className="pref-content">
                <strong>General email notifications</strong>
                <p>Receive important account updates and platform announcements.</p>
              </div>
              <label className="toggle-switch">
                <input
                  type="checkbox"
                  checked={prefs.email_notifications_enabled}
                  onChange={(e) => handlePrefChange("email_notifications_enabled", e.target.checked)}
                />
                <span className="toggle-slider"></span>
              </label>
            </article>
            <article className="pref-card">
              <div className="pref-icon"><Bell size={20} /></div>
              <div className="pref-content">
                <strong>Inactivity reminders</strong>
                <p>Get reminded when you haven't visited for a few days. Helps you not miss opportunities.</p>
              </div>
              <label className="toggle-switch">
                <input
                  type="checkbox"
                  checked={prefs.inactivity_reminders_enabled}
                  onChange={(e) => handlePrefChange("inactivity_reminders_enabled", e.target.checked)}
                />
                <span className="toggle-slider"></span>
              </label>
            </article>
            <article className="pref-card">
              <div className="pref-icon"><i className="fa-solid fa-graduation-cap" style={{fontSize: 20}} /></div>
              <div className="pref-content">
                <strong>New scholarship alerts</strong>
                <p>Be notified when new scholarships matching your profile are added.</p>
              </div>
              <label className="toggle-switch">
                <input
                  type="checkbox"
                  checked={prefs.scholarship_alerts_enabled}
                  onChange={(e) => handlePrefChange("scholarship_alerts_enabled", e.target.checked)}
                />
                <span className="toggle-slider"></span>
              </label>
            </article>
          </div>
          <p className="privacy-copy profile-privacy"><ShieldCheck size={15} /> Your profile is private and used only to personalize your matches. You can unsubscribe from reminder emails at any time.</p>
        </>
      )}
    </section>
  );
}

type AdminStudentApplication = Application & {
  application_date?: string | null;
  created_at?: string;
  updated_at?: string;
};
type AdminStudentSaved = { saved_at: string; scholarship: Scholarship };
type AdminStudentRec = {
  scholarship_id: number;
  relevance_score: number;
  eligibility_status: string;
  explanation: string;
  generated_at: string;
  scholarship: Scholarship;
};
type AdminStudentActivity = {
  id: number;
  activity_type: string;
  description: string;
  created_at: string;
};
type AdminStudent = {
  id: number;
  full_name: string;
  email: string;
  email_verified?: boolean;
  created_at?: string;
  last_login_at?: string | null;
  last_activity_at?: string | null;
  profile: Profile | null;
  applications?: AdminStudentApplication[];
  saved_scholarships?: AdminStudentSaved[];
  recommendations?: AdminStudentRec[];
  recent_activities?: AdminStudentActivity[];
};
type AdminAppRecord = Application & {
  application_date?: string | null;
  created_at?: string;
  student: {
    id: number;
    full_name: string;
    email?: string;
    email_verified?: boolean;
    matric_number?: string | null;
    faculty?: string | null;
    department?: string | null;
    academic_level?: string | null;
    cgpa?: number | null;
    financial_need_category?: string | null;
    profile_completion?: number;
  };
};

function AdminView({
  tab,
  metrics,
  onMetricsChange,
}: {
  tab: Tab;
  metrics: Metrics | null;
  onMetricsChange: (next: Metrics) => void;
}) {
  const [message, setMessage] = useState("");
  const [students, setStudents] = useState<AdminStudent[]>([]);
  const [adminApps, setAdminApps] = useState<AdminAppRecord[]>([]);
  const [adminScholarships, setAdminScholarships] = useState<Scholarship[]>([]);
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  // Detail modal state
  const [selectedStudent, setSelectedStudent] = useState<AdminStudent | null>(null);
  const [selectedScholarship, setSelectedScholarship] = useState<Scholarship | null>(null);
  const [selectedApplication, setSelectedApplication] = useState<AdminAppRecord | null>(null);
  // Email notification state
  const [emailStats, setEmailStats] = useState<{
    total_students: number;
    active_students: number;
    inactive_3d: number;
    inactive_7d: number;
    inactive_14d: number;
    inactive_30d: number;
    total_emails_sent: number;
    successful_deliveries: number;
    failed_deliveries: number;
  } | null>(null);
  const [emailConfig, setEmailConfig] = useState<{
    inactivity_intervals: number[];
    email_notifications_enabled: boolean;
    reminder_time_hour: number;
    reminder_time_minute: number;
  } | null>(null);
  const [emailLogs, setEmailLogs] = useState<{
    id: number;
    student_id: number;
    email_type: string;
    inactivity_days: number;
    subject: string;
    sent_at: string;
    delivery_status: string;
    error_message: string | null;
  }[]>([]);
  const [emailLogsPage, setEmailLogsPage] = useState(1);
  const [emailLogsLoading, setEmailLogsLoading] = useState(false);
  const [testEmailLoading, setTestEmailLoading] = useState(false);
  const [triggerCheckLoading, setTriggerCheckLoading] = useState(false);
  const [previewDays, setPreviewDays] = useState(3);
  const [studentQuery, setStudentQuery] = useState("");
  const [scholarshipQuery, setScholarshipQuery] = useState("");
  const [adminScholarshipPage, setAdminScholarshipPage] = useState(1);

  const loadEmailLogs = useCallback(async (page: number) => {
    setEmailLogsLoading(true);
    try {
      const result = await api<{ items: typeof emailLogs; total: number }>(`/admin/email/logs?page=${page}&page_size=20`);
      setEmailLogs(result.items);
      setEmailLogsPage(page);
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "Could not load email logs.");
    } finally {
      setEmailLogsLoading(false);
    }
  }, []);

  const loadAdminData = useCallback(() => {
    api<Metrics>("/admin/dashboard").then(onMetricsChange).catch(() => {});
    api<typeof students>("/admin/students").then(setStudents).catch((reason: unknown) => setMessage(reason instanceof Error ? reason.message : "Could not load students."));
    api<typeof adminApps>("/admin/applications").then(setAdminApps).catch((reason: unknown) => setMessage(reason instanceof Error ? reason.message : "Could not load applications."));
    api<Scholarship[]>("/admin/scholarships").then(setAdminScholarships).catch((reason: unknown) => setMessage(reason instanceof Error ? reason.message : "Could not load scholarship records."));
    api<AdminUser[]>("/admin/admins").then(setAdmins).catch((reason: unknown) => setMessage(reason instanceof Error ? reason.message : "Could not load administrators."));
    api<typeof emailStats>("/admin/email/stats").then(setEmailStats).catch(() => {});
    api<typeof emailConfig>("/admin/email/config").then(setEmailConfig).catch(() => {});
    void loadEmailLogs(1);
  }, [loadEmailLogs, onMetricsChange]);

  useEffect(() => {
    loadAdminData();
  }, [tab, loadAdminData]);

  // Keep open detail modals synced whenever background updates arrive
  useEffect(() => {
    setSelectedStudent((current) => (current ? students.find((s) => s.id === current.id) ?? current : null));
  }, [students]);

  useEffect(() => {
    setSelectedScholarship((current) => (current ? adminScholarships.find((s) => s.id === current.id) ?? current : null));
  }, [adminScholarships]);

  useEffect(() => {
    setSelectedApplication((current) => (current ? adminApps.find((a) => a.id === current.id) ?? current : null));
  }, [adminApps]);

  // Real-time SSE listener for student registrations, profile/scholarship activity, and admin updates
  useEffect(() => {
    let active = true;
    let controller: AbortController | null = null;
    let reconnectTimer: number | null = null;
    let refreshTimer: number | null = null;
    let retryDelayMs = 1500;

    const scheduleRefresh = () => {
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => {
        if (active) loadAdminData();
      }, 200);
    };

    const connect = async () => {
      const token = localStorage.getItem("scholarmatch-token");
      if (!token || !active) return;

      controller = new AbortController();
      const apiBase = import.meta.env.VITE_API_URL ?? "/api";

      try {
        const response = await fetch(`${apiBase}/admin/events`, {
          method: "GET",
          headers: {
            Accept: "text/event-stream",
            Authorization: `Bearer ${token}`,
          },
          signal: controller.signal,
        });

        if (!response.ok || !response.body) {
          throw new Error(`Stream unavailable (${response.status})`);
        }

        retryDelayMs = 1500;
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (active) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split("\n\n");
          buffer = frames.pop() ?? "";
          for (const frame of frames) {
            if (frame.includes("event: update") || frame.includes("data:")) {
              scheduleRefresh();
            }
          }
        }
      } catch {
        // Reconnect below unless unmounted
      }

      if (active) {
        reconnectTimer = window.setTimeout(() => {
          retryDelayMs = Math.min(retryDelayMs * 2, 10000);
          void connect();
        }, retryDelayMs);
      }
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        scheduleRefresh();
      }
    };

    void connect();
    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);

    return () => {
      active = false;
      controller?.abort();
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    };
  }, [loadAdminData]);

  const createAdmin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const payload = Object.fromEntries(form.entries());
    try {
      const created = await api<AdminUser>("/admin/admins", { method: "POST", body: JSON.stringify(payload) });
      setAdmins((current) => [created, ...current]);
      api<Metrics>("/admin/dashboard").then(onMetricsChange).catch(() => {});
      setMessage(`Administrator ${created.email} created.`);
      formElement.reset();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "Could not create administrator.");
    }
  };

  const sendTestEmail = async () => {
    setTestEmailLoading(true);
    try {
      const result = await api<{ success: boolean; subject: string }>("/admin/email/test", {
        method: "POST",
        body: JSON.stringify({ to_email: "test@lasu.edu.ng", inactivity_days: previewDays }),
      });
      if (result.success) {
        setMessage(`Test email sent successfully for ${previewDays}-day reminder!`);
      } else {
        setMessage("Test email failed. Check SMTP configuration.");
      }
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "Could not send test email.");
    } finally {
      setTestEmailLoading(false);
    }
  };

  const triggerInactivityCheck = async () => {
    setTriggerCheckLoading(true);
    try {
      const result = await api<{ triggered: boolean; stats: { sent: number; skipped: number; failed: number } }>("/admin/email/trigger", {
        method: "POST",
      });
      setMessage(`Inactivity check triggered: ${result.stats.sent} sent, ${result.stats.skipped} skipped, ${result.stats.failed} failed.`);
      // Refresh stats
      api<typeof emailStats>("/admin/email/stats").then(setEmailStats).catch(() => {});
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "Could not trigger check.");
    } finally {
      setTriggerCheckLoading(false);
    }
  };

  const createScholarship = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const value = Object.fromEntries(form.entries());
    const min = String(value.minimum_cgpa ?? "");
    const deadline = String(value.application_deadline ?? "");
    const payload = {
      ...value,
      logo_url: String(value.logo_url ?? "").trim() || null,
      minimum_cgpa: min ? Number(min) : null,
      application_deadline: deadline || null,
      eligible_faculties: String(value.eligible_faculties ?? "").split(",").map((x) => x.trim()).filter(Boolean),
      eligible_departments: String(value.eligible_departments ?? "").split(",").map((x) => x.trim()).filter(Boolean),
      eligible_levels: String(value.eligible_levels ?? "").split(",").map((x) => x.trim()).filter(Boolean),
      financial_need_requirement: String(value.financial_need_requirement ?? "") || null,
      other_requirements: String(value.other_requirements ?? "").split(",").map((x) => x.trim()).filter(Boolean),
      required_documents: String(value.required_documents ?? "").split(",").map((x) => x.trim()).filter(Boolean),
      application_url: String(value.application_url ?? "") || null,
      source_type: value.source_type || "internal",
    };
    try {
      const created = await api<Scholarship>("/admin/scholarships", { method: "POST", body: JSON.stringify(payload) });
      setAdminScholarships((current) => [created, ...current]);
      setMessage("Scholarship created and marked unverified pending review.");
      formElement.reset();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "Could not create scholarship.");
    }
  };
  const updateScholarshipStatus = async (item: Scholarship, verification_status: string, scholarship_status: string) => {
    try {
      const updated = await api<Scholarship>(`/admin/scholarships/${item.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ verification_status, scholarship_status }),
      });
      setAdminScholarships((current) => current.map((record) => record.id === item.id ? updated : record));
      setSelectedScholarship((current) => current?.id === item.id ? updated : current);
      setMessage(`${item.name} updated to ${verification_status} (${scholarship_status}).`);
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "Could not update scholarship status.");
    }
  };
  const verifyScholarship = (item: Scholarship) => updateScholarshipStatus(item, "verified", "active");
  const updateAdminApplicationStatus = async (appRecord: AdminAppRecord, application_status: string) => {
    try {
      const updated = await api<Application & { application_date?: string | null }>(`/applications/${appRecord.id}`, {
        method: "PUT",
        body: JSON.stringify({ application_status }),
      });
      setAdminApps((current) => current.map((row) => row.id === appRecord.id ? { ...row, application_status: updated.application_status, application_date: updated.application_date } : row));
      setSelectedApplication((current) => current?.id === appRecord.id ? { ...current, application_status: updated.application_status, application_date: updated.application_date } : current);
      setStudents((current) => current.map((st) => ({
        ...st,
        applications: st.applications?.map((a) => a.id === appRecord.id ? { ...a, application_status: updated.application_status, application_date: updated.application_date } : a),
      })));
      setMessage(`Application status updated to ${application_status.replace("_", " ")}.`);
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "Could not update application status.");
    }
  };
  return (
    <section className="page-content">
      <PageHeading eyebrow="ADMINISTRATION" title="System overview" description="Manage the scholarship directory and monitor platform activity." />
      {message && <div className="alert"><span>{message}</span><button aria-label="Dismiss" onClick={() => setMessage("")}><X size={16} /></button></div>}
      <div className="stat-grid admin-stats">
        <StatCard icon={<UserRound size={18} />} label="Registered students" value={metrics?.students ?? "—"} note="Student accounts" tint="green" />
        <StatCard icon={<ShieldCheck size={18} />} label="Administrators" value={metrics?.administrators ?? admins.length} note="Admin accounts" tint="lilac" />
        <StatCard icon={<GraduationCap size={18} />} label="Active scholarships" value={metrics?.active_scholarships ?? "—"} note="Currently listed" tint="amber" />
        <StatCard icon={<Bookmark size={18} />} label="Scholarships saved" value={metrics?.saved_scholarships ?? "—"} note="Across all students" tint="blue" />
        <StatCard icon={<BookOpenCheck size={18} />} label="Applications tracked" value={metrics?.tracked_applications ?? "—"} note="Student activity" tint="lilac" />
      </div>
      <div className="admin-columns">
        <form className="profile-form admin-form" onSubmit={createScholarship}>
          <div className="form-section-title"><h2>Add scholarship listing</h2><span>Marked unverified until reviewed</span></div>
          <label>Scholarship name<input name="name" required minLength={3} /></label>
          <div className="form-grid">
            <label>Provider<input name="provider" required /></label>
            <label>Provider logo URL (optional)<input name="logo_url" type="url" placeholder="https://example.org/logo.png" /></label>
            <label>Category<select name="category"><option>Merit-based</option><option>Need-based</option><option>Government</option><option>Corporate</option><option>University</option><option>Research</option></select></label>
            <label>Source type<select name="source_type"><option value="internal">Internal (LASU/Local)</option><option value="external">External (Global/International)</option></select></label>
            <label>Country<input name="country" placeholder="e.g. Nigeria, USA, UK, Germany" /></label>
            <label>Award amount<input name="award_amount" placeholder="e.g. Tuition support" /></label>
            <label>Minimum CGPA<input name="minimum_cgpa" type="number" min="0" max="5" step="0.01" /></label>
            <label>Deadline<input name="application_deadline" type="date" /></label>
            <label>Eligible faculties<input name="eligible_faculties" placeholder="Comma-separated" /></label>
            <label>Eligible departments<input name="eligible_departments" placeholder="Comma-separated" /></label>
            <label>Eligible levels<input name="eligible_levels" placeholder="e.g. 200, 300" /></label>
            <label>Financial-need requirement<input name="financial_need_requirement" placeholder="e.g. high" /></label>
            <label>Official application URL<input name="application_url" type="url" /></label>
          </div>
          <label>Description<textarea name="description" required minLength={10} rows={3} /></label>
          <label>Other eligibility requirements<input name="other_requirements" placeholder="Comma-separated" /></label>
          <label>Required documents<input name="required_documents" placeholder="Comma-separated" /></label>
          <button className="button button-primary" type="submit">Create listing <ArrowRight size={15} /></button>
        </form>
        <div className="admin-table-card">
          <div className="form-section-title"><h2>Scholarship review</h2><span>{adminScholarships.length} records</span></div>
          <div className="search-field" style={{marginBottom: 10}}>
            <Search size={15} />
            <input
              value={scholarshipQuery}
              onChange={(event) => { setScholarshipQuery(event.target.value); setAdminScholarshipPage(1); }}
              placeholder="Filter catalog by name, provider, country, status..."
              aria-label="Filter scholarship review catalog"
            />
          </div>
          {(() => {
            const q = scholarshipQuery.trim().toLowerCase();
            const filtered = q
              ? adminScholarships.filter((s) =>
                  `${s.name} ${s.provider} ${s.country ?? ""} ${s.category} ${s.verification_status}`.toLowerCase().includes(q),
                )
              : adminScholarships;
            const pageSize = 25;
            const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
            const currentPage = Math.min(adminScholarshipPage, totalPages);
            const paged = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

            return (
              <>
                <div style={{maxHeight: 460, overflowY: "auto"}}>
                  {paged.map((item) => {
                    const applicantCount = adminApps.filter((a) => a.scholarship_id === item.id).length;
                    return (
                      <div className="admin-list-row" key={item.id}>
                        <div style={{cursor: "pointer", flex: 1}} onClick={() => setSelectedScholarship(item)}>
                          <strong>{item.name}</strong>
                          <span>
                            {item.provider} · {item.country || "—"} · {item.source_type || "external"} · {item.verification_status}
                            {applicantCount > 0 ? ` · ${applicantCount} applicant${applicantCount === 1 ? "" : "s"}` : ""}
                          </span>
                        </div>
                        <div style={{display:"flex", gap:"8px", alignItems:"center", flexWrap:"wrap"}}>
                          <button className="review-button" onClick={(e) => { e.stopPropagation(); setSelectedScholarship(item); }}>
                            Review
                          </button>
                          {item.verification_status !== "verified" ? (
                            <button className="review-button" disabled={!item.application_url} title={!item.application_url ? "Add an official application URL before publishing" : undefined} onClick={(e) => { e.stopPropagation(); void verifyScholarship(item); }}>
                              {item.application_url ? "Verify & publish" : "Needs official URL"}
                            </button>
                          ) : (
                            <span className="status-pill">Published</span>
                          )}
                          <button className="review-button" style={{background:"#fff4f1", borderColor:"#f0d7d2", color:"#a44c3d"}} onClick={(e) => {
                            e.stopPropagation();
                            if (confirm(`Delete "${item.name}"? This cannot be undone.`)) {
                              api(`/admin/scholarships/${item.id}`, { method: "DELETE" }).then(() => {
                                setAdminScholarships((current) => current.filter((s) => s.id !== item.id));
                                setMessage(`Deleted ${item.name}`);
                              }).catch((reason) => setMessage(reason instanceof Error ? reason.message : "Could not delete."));
                            }
                          }}>
                            Delete
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {filtered.length === 0 && <p className="muted-copy">{adminScholarships.length ? "No scholarships match your filter." : "No scholarship records yet."}</p>}
                {totalPages > 1 && (
                  <div style={{display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginTop: 12, fontSize: 13.5, color: "var(--muted)"}}>
                    <button className="button button-outline" disabled={currentPage <= 1} onClick={() => setAdminScholarshipPage(currentPage - 1)}>Previous</button>
                    <span>Page {currentPage} of {totalPages} ({filtered.length} shown)</span>
                    <button className="button button-outline" disabled={currentPage >= totalPages} onClick={() => setAdminScholarshipPage(currentPage + 1)}>Next</button>
                  </div>
                )}
              </>
            );
          })()}
        </div>
      </div>
      <div className="form-section-title student-title"><h2>Student scholarship applications</h2><span>{adminApps.length} tracked</span></div>
      {adminApps.length ? adminApps.map((item) => (
        <div className="admin-list-row" key={item.id} onClick={() => setSelectedApplication(item)} style={{cursor: "pointer"}}>
          <div>
            <strong>{item.scholarship.name}</strong>
            <span>
              {item.student.full_name}{item.student.email ? ` (${item.student.email})` : ""}
              {item.student.faculty ? ` · ${item.student.faculty}` : ""}
              {item.student.cgpa != null ? ` · CGPA ${item.student.cgpa.toFixed(2)}` : ""}
              {` · ${item.scholarship.provider} · ${item.scholarship.award_amount}`}
            </span>
          </div>
          <div className="student-db-meta">
            <button
              className="review-button"
              onClick={(e) => {
                e.stopPropagation();
                const fullStudent = students.find((s) => s.id === item.student.id);
                if (fullStudent) setSelectedStudent(fullStudent);
                else setSelectedApplication(item);
              }}
            >
              Student details
            </button>
            <button
              className="review-button"
              onClick={(e) => {
                e.stopPropagation();
                const fullScholarship = adminScholarships.find((s) => s.id === item.scholarship.id) ?? item.scholarship;
                setSelectedScholarship(fullScholarship);
              }}
            >
              Scholarship details
            </button>
            <span className="status-pill">{item.application_status.replace("_", " ")}</span>
          </div>
        </div>
      )) : <p className="muted-copy">No application activity yet.</p>}
      <div className="form-section-title student-title"><h2>Administrators</h2><span>{admins.length} account{admins.length !== 1 ? "s" : ""}</span></div>
      <div className="admin-columns">
        <form className="profile-form admin-form" onSubmit={createAdmin}>
          <div className="form-section-title"><h2>Create administrator</h2><span>Full access to manage the platform</span></div>
          <label>Full name<input name="full_name" required minLength={2} placeholder="e.g. Ada Okafor" /></label>
          <label>Email<input name="email" type="email" required placeholder="admin@lasu.edu.ng" /></label>
          <label>Password<PasswordField name="password" autoComplete="new-password" required minLength={10} placeholder="At least 10 characters" /></label>
          <button className="button button-primary" type="submit">Create administrator <ArrowRight size={15} /></button>
        </form>
        <div className="admin-table-card">
          <div className="form-section-title"><h2>Administrator accounts</h2><span>{admins.length} total</span></div>
          {admins.map((admin) => (
            <div className="admin-list-row" key={admin.id}>
              <div><strong>{admin.full_name}</strong><span>{admin.email}</span></div>
              <span className="status-pill">Administrator</span>
            </div>
          ))}
          {admins.length === 0 && <p className="muted-copy">No administrators yet.</p>}
        </div>
      </div>
      <div className="form-section-title student-title">
        <h2>Student database</h2>
        <span>{students.length} accounts · saved &amp; applied scholarships per student</span>
      </div>
      <div className="filter-bar" style={{marginBottom: 14}}>
        <div className="search-field" style={{flex: 1}}>
          <Search size={17} />
          <input
            value={studentQuery}
            onChange={(event) => setStudentQuery(event.target.value)}
            placeholder="Filter students by name, email, matric, faculty, or scholarship..."
            aria-label="Filter student database"
          />
        </div>
        <button className="button button-outline" type="button" onClick={loadAdminData}>
          Refresh data
        </button>
      </div>
      {(() => {
        const q = studentQuery.trim().toLowerCase();
        const filteredStudents = q
          ? students.filter((st) => {
              const haystack = [
                st.full_name,
                st.email,
                st.profile?.matric_number ?? "",
                st.profile?.faculty ?? "",
                st.profile?.department ?? "",
                ...(st.applications ?? []).map((a) => a.scholarship.name),
                ...(st.saved_scholarships ?? []).map((sv) => sv.scholarship.name),
              ].join(" ").toLowerCase();
              return haystack.includes(q);
            })
          : students;

        if (!filteredStudents.length) {
          return <p className="muted-copy">{students.length ? "No students match your search." : "No student accounts yet."}</p>;
        }

        return (
          <div style={{display: "grid", gap: 12}}>
            {filteredStudents.map((student) => (
              <article
                key={student.id}
                className="admin-table-card"
                onClick={() => setSelectedStudent(student)}
                style={{cursor: "pointer", minHeight: 0, padding: "16px 18px"}}
              >
                <div className="admin-list-row" style={{paddingTop: 0}}>
                  <div>
                    <strong style={{fontSize: 15}}>{student.full_name}</strong>
                    <span>
                      {student.email}
                      {student.profile?.matric_number ? ` · Matric ${student.profile.matric_number}` : ""}
                      {student.profile?.faculty ? ` · ${student.profile.faculty}` : ""}
                      {student.profile?.department ? ` / ${student.profile.department}` : ""}
                      {student.profile?.academic_level ? ` · Level ${student.profile.academic_level}` : ""}
                      {student.profile?.cgpa != null ? ` · CGPA ${student.profile.cgpa.toFixed(2)}` : ""}
                      {student.last_activity_at ? ` · Active ${new Date(student.last_activity_at).toLocaleString()}` : ""}
                    </span>
                    {student.recent_activities && student.recent_activities.length > 0 && (
                      <span style={{display: "block", marginTop: 3, fontSize: 12, color: "#4d617a"}}>
                        Latest activity: {student.recent_activities[0].description}
                      </span>
                    )}
                  </div>
                  <div className="student-db-meta">
                    {student.email_verified === false ? (
                      <button
                        className="review-button"
                        onClick={(e) => {
                          e.stopPropagation();
                          api<{ id: number; email_verified: boolean }>(`/admin/students/${student.id}/verify`, { method: "POST" })
                            .then(() => {
                              setStudents((current) => current.map((s) => s.id === student.id ? { ...s, email_verified: true } : s));
                              setMessage(`Verified ${student.email}.`);
                            })
                            .catch((reason) => setMessage(reason instanceof Error ? reason.message : "Could not verify student."));
                        }}
                      >
                        Verify email
                      </button>
                    ) : (
                      <span className="status-pill">Verified</span>
                    )}
                    <span className="status-pill">{student.saved_scholarships?.length ?? 0} saved</span>
                    <span className="status-pill">{student.applications?.length ?? 0} applied</span>
                    <span className="status-pill">{student.profile?.profile_completion ?? 0}% profile</span>
                    <button
                      className="review-button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedStudent(student);
                      }}
                    >
                      Full details
                    </button>
                  </div>
                </div>

                <div style={{display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(260px, 100%), 1fr))", gap: 12, marginTop: 12}}>
                  <div style={{background: "#f8fafc", border: "1px solid #e6e8ec", borderRadius: 10, padding: "12px 14px"}}>
                    <strong style={{display: "block", fontSize: 13.5, marginBottom: 8, color: "#12203a"}}>
                      Saved Scholarships ({student.saved_scholarships?.length ?? 0})
                    </strong>
                    {student.saved_scholarships && student.saved_scholarships.length > 0 ? (
                      <div style={{display: "grid", gap: 8}}>
                        {student.saved_scholarships.map((savedItem) => (
                          <div key={savedItem.scholarship.id} style={{display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 13}}>
                            <div style={{minWidth: 0}}>
                              <strong style={{display: "block", fontSize: 13}}>{savedItem.scholarship.name}</strong>
                              <span style={{color: "#5f6b7a", fontSize: 12}}>{savedItem.scholarship.provider} · {savedItem.scholarship.award_amount}</span>
                            </div>
                            <button
                              className="review-button"
                              onClick={(e) => {
                                e.stopPropagation();
                                const full = adminScholarships.find((s) => s.id === savedItem.scholarship.id) ?? savedItem.scholarship;
                                setSelectedScholarship(full);
                              }}
                            >
                              View
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <span style={{fontSize: 13, color: "#6b7687"}}>No saved scholarships yet.</span>
                    )}
                  </div>

                  <div style={{background: "#f8fafc", border: "1px solid #e6e8ec", borderRadius: 10, padding: "12px 14px"}}>
                    <strong style={{display: "block", fontSize: 13.5, marginBottom: 8, color: "#12203a"}}>
                      Applied Scholarships ({student.applications?.length ?? 0})
                    </strong>
                    {student.applications && student.applications.length > 0 ? (
                      <div style={{display: "grid", gap: 8}}>
                        {student.applications.map((appItem) => (
                          <div key={appItem.id} style={{display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, fontSize: 13}}>
                            <div style={{minWidth: 0}}>
                              <strong style={{display: "block", fontSize: 13}}>{appItem.scholarship.name}</strong>
                              <span style={{color: "#5f6b7a", fontSize: 12}}>
                                {appItem.scholarship.provider} · {appItem.scholarship.award_amount}
                                {appItem.application_date ? ` · ${appItem.application_date}` : ""}
                              </span>
                            </div>
                            <div style={{display: "flex", gap: 6, alignItems: "center"}}>
                              <span className="status-pill">{appItem.application_status.replace("_", " ")}</span>
                              <button
                                className="review-button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const full = adminScholarships.find((s) => s.id === appItem.scholarship.id) ?? appItem.scholarship;
                                  setSelectedScholarship(full);
                                }}
                              >
                                View
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <span style={{fontSize: 13, color: "#6b7687"}}>No scholarship applications yet.</span>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        );
      })()}

      <div className="form-section-title student-title"><h2>Email Notifications</h2><span>Automated inactivity reminders for students</span></div>
      <div className="admin-columns">
        <div className="admin-table-card">
          <div className="form-section-title"><h2>Inactivity Overview</h2><span>Students grouped by days since last activity</span></div>
          {emailStats && (
            <div className="email-stats-grid">
              <StatCard icon={<UserRound size={18} />} label="Total Students" value={emailStats.total_students} note="All registered" tint="blue" />
              <StatCard icon={<Check size={18} />} label="Active (≤3 days)" value={emailStats.active_students} note="Recently active" tint="green" />
              <StatCard icon={<AlertCircle size={18} />} label="3–7 days inactive" value={emailStats.inactive_3d} note="First reminder due" tint="amber" />
              <StatCard icon={<AlertCircle size={18} />} label="7–14 days inactive" value={emailStats.inactive_7d} note="Second reminder due" tint="amber" />
              <StatCard icon={<AlertCircle size={18} />} label="14–30 days inactive" value={emailStats.inactive_14d} note="Third reminder due" tint="lilac" />
              <StatCard icon={<X size={18} />} label="30+ days inactive" value={emailStats.inactive_30d} note="Final reminder due" tint="red" />
            </div>
          )}
          {emailStats && (
            <div className="email-stats-grid" style={{marginTop: 12}}>
              <StatCard icon={<Mail size={18} />} label="Total Emails Sent" value={emailStats.total_emails_sent} note="All reminders" tint="blue" />
              <StatCard icon={<Check size={18} />} label="Delivered" value={emailStats.successful_deliveries} note="Successfully sent" tint="green" />
              <StatCard icon={<AlertCircle size={18} />} label="Failed" value={emailStats.failed_deliveries} note="Delivery failed" tint="red" />
            </div>
          )}
        </div>
        <div className="admin-table-card">
          <div className="form-section-title"><h2>Actions</h2><span>Test and trigger email notifications</span></div>
          <div style={{display: "flex", flexDirection: "column", gap: 12}}>
            <div>
              <label style={{display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8}}>
                <select
                  value={previewDays}
                  onChange={(e) => setPreviewDays(Number(e.target.value))}
                  style={{padding: "9px 12px", borderRadius: 8, border: "1px solid var(--line)", background: "white", fontSize: 14}}
                >
                  <option value={3}>3 days (First reminder)</option>
                  <option value={7}>7 days (Second reminder)</option>
                  <option value={14}>14 days (Third reminder)</option>
                  <option value={30}>30 days (Final reminder)</option>
                </select>
                <button
                  className="button button-primary"
                  onClick={sendTestEmail}
                  disabled={testEmailLoading}
                >
                  {testEmailLoading ? <span className="spinner" /> : <>Send Test Email <ArrowRight size={14} /></>}
                </button>
              </label>
              <p style={{fontSize: 12.5, color: "var(--muted)", marginTop: 6}}>
                Sends a test reminder to test@lasu.edu.ng with the selected inactivity period.
              </p>
            </div>
            <div>
              <button
                className="button button-outline"
                onClick={triggerInactivityCheck}
                disabled={triggerCheckLoading}
                style={{width: "fit-content"}}
              >
                {triggerCheckLoading ? <span className="spinner" /> : <>Trigger Inactivity Check <ArrowRight size={14} /></>}
              </button>
              <p style={{fontSize: 12.5, color: "var(--muted)", marginTop: 6}}>
                Manually runs the daily inactivity check for all intervals.
              </p>
            </div>
            <div>
              <button
                className="button button-ghost"
                type="button"
                onClick={() => setMessage("Email templates are active and automatically sent for welcome, verification, and inactivity reminders.")}
                style={{width: "fit-content"}}
              >
                Preview Email Template <ArrowRight size={14} />
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="form-section-title student-title"><h2>Email Notification Logs</h2><span>History of all sent reminder emails</span></div>
      <div className="admin-table-card">
        {emailLogsLoading ? <div className="loading-line">Loading email logs...</div> : (
          <>
            {emailLogs.length ? (
              <div>
                {emailLogs.map((log) => (
                  <div className="admin-list-row" key={log.id}>
                    <div>
                      <strong>{log.subject}</strong>
                      <span>Student #{log.student_id} · {log.inactivity_days}d inactive · {new Date(log.sent_at).toLocaleString()}</span>
                    </div>
                    <div style={{display: "flex", gap: 8, alignItems: "center"}}>
                      <span className={`status-pill ${log.delivery_status === "sent" ? "" : "failed"}`}>
                        {log.delivery_status}
                      </span>
                      {log.error_message && <span style={{fontSize: 9, color: "var(--muted)"}} title={log.error_message}>⚠</span>}
                    </div>
                  </div>
                ))}
                <div style={{display: "flex", justifyContent: "center", gap: 8, marginTop: 12}}>
                  <button className="button button-outline" onClick={() => loadEmailLogs(emailLogsPage - 1)} disabled={emailLogsPage <= 1}>Previous</button>
                  <span style={{display: "flex", alignItems: "center", color: "var(--muted)"}}>Page {emailLogsPage}</span>
                  <button className="button button-outline" onClick={() => loadEmailLogs(emailLogsPage + 1)} disabled={emailLogs.length < 20}>Next</button>
                </div>
              </div>
            ) : (
              <p className="muted-copy">No email logs yet.</p>
            )}
          </>
        )}
      </div>

      <div className="notice-strip"><span className="notice-icon"><ShieldCheck size={18} /></span><p><strong>Verify listings before publishing</strong> Only display records as verified after confirming their provider, eligibility requirements, deadline, and official application URL.</p></div>

      {/* Student Detail Modal */}
      {selectedStudent && (
        <div className="modal-overlay" onClick={() => setSelectedStudent(null)}>
          <div className="details-modal" onClick={(e) => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setSelectedStudent(null)}><X size={18} /></button>
            <div className="modal-provider">
              <h2>{selectedStudent.full_name}</h2>
            </div>
            <div className="modal-description">
              {selectedStudent.email} · {selectedStudent.email_verified === false ? "Unverified email" : "Verified account"}
            </div>
            <div className="modal-facts">
              <div>
                <span>Matric Number</span>
                <strong>{selectedStudent.profile?.matric_number || "—"}</strong>
              </div>
              <div>
                <span>Faculty</span>
                <strong>{selectedStudent.profile?.faculty || "—"}</strong>
              </div>
              <div>
                <span>Department</span>
                <strong>{selectedStudent.profile?.department || "—"}</strong>
              </div>
              <div>
                <span>Academic Level</span>
                <strong>{selectedStudent.profile?.academic_level || "—"}</strong>
              </div>
              <div>
                <span>CGPA</span>
                <strong>{selectedStudent.profile?.cgpa != null ? selectedStudent.profile.cgpa.toFixed(2) : "—"}</strong>
              </div>
              <div>
                <span>Financial Need</span>
                <strong>{selectedStudent.profile?.financial_need_category || "—"}</strong>
              </div>
              <div>
                <span>Profile Completion</span>
                <strong>{selectedStudent.profile?.profile_completion ?? 0}%</strong>
              </div>
              <div>
                <span>Recommendations Ready</span>
                <strong>{selectedStudent.profile?.recommendations_ready ? "Yes" : "No"}</strong>
              </div>
              <div>
                <span>Registered</span>
                <strong>{selectedStudent.created_at ? new Date(selectedStudent.created_at).toLocaleDateString() : "—"}</strong>
              </div>
              <div>
                <span>Last Active</span>
                <strong>{selectedStudent.last_activity_at ? new Date(selectedStudent.last_activity_at).toLocaleString() : "—"}</strong>
              </div>
            </div>
            {selectedStudent.profile?.scholarship_interests && selectedStudent.profile.scholarship_interests.length > 0 && (
              <div className="modal-eligibility">
                <strong>Scholarship Interests</strong>
                <p>{selectedStudent.profile.scholarship_interests.join(", ")}</p>
              </div>
            )}
            {selectedStudent.profile?.achievements && selectedStudent.profile.achievements.length > 0 && (
              <div className="modal-eligibility">
                <strong>Achievements</strong>
                <p>{selectedStudent.profile.achievements.join("; ")}</p>
              </div>
            )}

            <div className="modal-eligibility" style={{marginTop: 14}}>
              <strong>Applied Scholarships ({selectedStudent.applications?.length ?? 0})</strong>
              {selectedStudent.applications && selectedStudent.applications.length > 0 ? (
                <div style={{display: "grid", gap: 8, marginTop: 8}}>
                  {selectedStudent.applications.map((appItem) => (
                    <div key={appItem.id} className="admin-list-row" style={{padding: "8px 10px", background: "#f8fafc", borderRadius: 8, border: "1px solid #e6e8ec"}}>
                      <div style={{minWidth: 0}}>
                        <strong style={{whiteSpace: "normal"}}>{appItem.scholarship.name}</strong>
                        <span>
                          {appItem.scholarship.provider} · {appItem.scholarship.award_amount}
                          {appItem.application_date ? ` · Applied ${appItem.application_date}` : ""}
                          {appItem.notes ? ` · Note: ${appItem.notes}` : ""}
                        </span>
                      </div>
                      <div style={{display: "flex", gap: 6, alignItems: "center"}}>
                        <span className="status-pill">{appItem.application_status.replace("_", " ")}</span>
                        <button
                          className="review-button"
                          onClick={() => {
                            const full = adminScholarships.find((s) => s.id === appItem.scholarship.id) ?? appItem.scholarship;
                            setSelectedStudent(null);
                            setSelectedScholarship(full);
                          }}
                        >
                          View scholarship
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p>No scholarship applications tracked yet.</p>
              )}
            </div>

            <div className="modal-eligibility" style={{marginTop: 14}}>
              <strong>Saved Scholarships ({selectedStudent.saved_scholarships?.length ?? 0})</strong>
              {selectedStudent.saved_scholarships && selectedStudent.saved_scholarships.length > 0 ? (
                <div style={{display: "grid", gap: 8, marginTop: 8}}>
                  {selectedStudent.saved_scholarships.map((savedItem) => (
                    <div key={savedItem.scholarship.id} className="admin-list-row" style={{padding: "8px 10px", background: "#f8fafc", borderRadius: 8, border: "1px solid #e6e8ec"}}>
                      <div style={{minWidth: 0}}>
                        <strong style={{whiteSpace: "normal"}}>{savedItem.scholarship.name}</strong>
                        <span>{savedItem.scholarship.provider} · {savedItem.scholarship.award_amount}</span>
                      </div>
                      <button
                        className="review-button"
                        onClick={() => {
                          const full = adminScholarships.find((s) => s.id === savedItem.scholarship.id) ?? savedItem.scholarship;
                          setSelectedStudent(null);
                          setSelectedScholarship(full);
                        }}
                      >
                        View scholarship
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p>No saved scholarships yet.</p>
              )}
            </div>

            <div className="modal-eligibility" style={{marginTop: 14}}>
              <strong>Matched / Reviewed Recommendations ({selectedStudent.recommendations?.length ?? 0})</strong>
              {selectedStudent.recommendations && selectedStudent.recommendations.length > 0 ? (
                <div style={{display: "grid", gap: 8, marginTop: 8}}>
                  {selectedStudent.recommendations.map((rec) => (
                    <div key={rec.scholarship_id} className="admin-list-row" style={{padding: "8px 10px", background: "#f8fafc", borderRadius: 8, border: "1px solid #e6e8ec"}}>
                      <div style={{minWidth: 0}}>
                        <strong style={{whiteSpace: "normal"}}>{rec.scholarship.name}</strong>
                        <span>{rec.scholarship.provider} · {Math.round(rec.relevance_score)}% match · {rec.eligibility_status.replace("_", " ")}</span>
                      </div>
                      <button
                        className="review-button"
                        onClick={() => {
                          const full = adminScholarships.find((s) => s.id === rec.scholarship.id) ?? rec.scholarship;
                          setSelectedStudent(null);
                          setSelectedScholarship(full);
                        }}
                      >
                        Review
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p>No recommendations generated yet.</p>
              )}
            </div>

            <div className="modal-eligibility" style={{marginTop: 14}}>
              <strong>Recent Activity ({selectedStudent.recent_activities?.length ?? 0})</strong>
              {selectedStudent.recent_activities && selectedStudent.recent_activities.length > 0 ? (
                <div style={{display: "grid", gap: 6, marginTop: 8}}>
                  {selectedStudent.recent_activities.map((act) => (
                    <div key={act.id} className="admin-list-row" style={{padding: "8px 10px", background: "#f8fafc", borderRadius: 8, border: "1px solid #e6e8ec"}}>
                      <div style={{minWidth: 0}}>
                        <strong style={{whiteSpace: "normal", fontSize: 13}}>{act.description}</strong>
                        <span>{new Date(act.created_at).toLocaleString()}</span>
                      </div>
                      <span className="status-pill">{act.activity_type.replace(/_/g, " ")}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p>No recorded activity yet.</p>
              )}
            </div>

            <div className="modal-actions">
              {selectedStudent.email_verified === false && (
                <button
                  className="button button-outline"
                  onClick={() => {
                    api<{ id: number; email_verified: boolean }>(`/admin/students/${selectedStudent.id}/verify`, { method: "POST" })
                      .then(() => {
                        setStudents((current) => current.map((s) => s.id === selectedStudent.id ? { ...s, email_verified: true } : s));
                        setSelectedStudent((prev) => prev ? { ...prev, email_verified: true } : prev);
                        setMessage(`Verified ${selectedStudent.email}.`);
                      })
                      .catch((reason) => setMessage(reason instanceof Error ? reason.message : "Could not verify student."));
                  }}
                >
                  Verify email
                </button>
              )}
              <button className="button button-primary" onClick={() => setSelectedStudent(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* Application Detail Modal */}
      {selectedApplication && (
        <div className="modal-overlay" onClick={() => setSelectedApplication(null)}>
          <div className="details-modal" onClick={(e) => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setSelectedApplication(null)}><X size={18} /></button>
            <div className="modal-provider">
              <h2>{selectedApplication.scholarship.name}</h2>
            </div>
            <div className="modal-description">
              Application by <strong>{selectedApplication.student.full_name}</strong>{selectedApplication.student.email ? ` (${selectedApplication.student.email})` : ""}
            </div>
            <div className="modal-facts">
              <div>
                <span>Student Matric</span>
                <strong>{selectedApplication.student.matric_number || "—"}</strong>
              </div>
              <div>
                <span>Faculty / Dept</span>
                <strong>{[selectedApplication.student.faculty, selectedApplication.student.department].filter(Boolean).join(" / ") || "—"}</strong>
              </div>
              <div>
                <span>Level &amp; CGPA</span>
                <strong>
                  {selectedApplication.student.academic_level ? `Level ${selectedApplication.student.academic_level}` : "—"}
                  {selectedApplication.student.cgpa != null ? ` · ${selectedApplication.student.cgpa.toFixed(2)}` : ""}
                </strong>
              </div>
              <div>
                <span>Scholarship Provider</span>
                <strong>{selectedApplication.scholarship.provider}</strong>
              </div>
              <div>
                <span>Award Amount</span>
                <strong>{selectedApplication.scholarship.award_amount || "—"}</strong>
              </div>
              <div>
                <span>Deadline</span>
                <strong>{selectedApplication.scholarship.application_deadline ? formatDate(selectedApplication.scholarship.application_deadline) : "—"}</strong>
              </div>
              <div>
                <span>Application Date</span>
                <strong>{selectedApplication.application_date ? formatDate(selectedApplication.application_date) : "—"}</strong>
              </div>
              <div>
                <span>Application Status</span>
                <select
                  aria-label="Update application status"
                  value={selectedApplication.application_status}
                  onChange={(e) => void updateAdminApplicationStatus(selectedApplication, e.target.value)}
                >
                  {["planning", "in_progress", "submitted", "awarded", "not_selected"].map((status) => (
                    <option key={status} value={status}>{status.replace("_", " ")}</option>
                  ))}
                </select>
              </div>
            </div>
            {selectedApplication.notes && (
              <div className="modal-eligibility">
                <strong>Student Notes</strong>
                <p>{selectedApplication.notes}</p>
              </div>
            )}
            <div className="modal-actions">
              <button
                className="button button-outline"
                onClick={() => {
                  const fullStudent = students.find((s) => s.id === selectedApplication.student.id);
                  setSelectedApplication(null);
                  if (fullStudent) setSelectedStudent(fullStudent);
                }}
              >
                Open Student Profile
              </button>
              <button
                className="button button-outline"
                onClick={() => {
                  const fullScholarship = adminScholarships.find((s) => s.id === selectedApplication.scholarship.id) ?? selectedApplication.scholarship;
                  setSelectedApplication(null);
                  setSelectedScholarship(fullScholarship);
                }}
              >
                Review Scholarship
              </button>
              <button className="button button-primary" onClick={() => setSelectedApplication(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* Scholarship Detail Modal */}
      {selectedScholarship && (
        <div className="modal-overlay" onClick={() => setSelectedScholarship(null)}>
          <div className="details-modal" onClick={(e) => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setSelectedScholarship(null)}><X size={18} /></button>
            <div className="modal-provider">
              <h2>{selectedScholarship.name}</h2>
            </div>
            <div className="modal-description">{selectedScholarship.description}</div>
            <div className="modal-match">
              <strong>Provider: {selectedScholarship.provider}</strong>
              <p>Country: {selectedScholarship.country || "—"}</p>
              <p>Category: {selectedScholarship.category}</p>
              <p>Source: {selectedScholarship.source_type || "external"}</p>
              <p>Status: {selectedScholarship.verification_status} · {selectedScholarship.scholarship_status}</p>
            </div>
            <div className="modal-facts">
              <div>
                <span>Award Amount</span>
                <strong>{selectedScholarship.award_amount || "—"}</strong>
              </div>
              <div>
                <span>Min CGPA</span>
                <strong>{selectedScholarship.minimum_cgpa != null ? selectedScholarship.minimum_cgpa.toFixed(2) : "—"}</strong>
              </div>
              <div>
                <span>Deadline</span>
                <strong>{selectedScholarship.application_deadline ? new Date(selectedScholarship.application_deadline).toLocaleDateString() : "—"}</strong>
              </div>
              <div>
                <span>Financial Need</span>
                <strong>{selectedScholarship.financial_need_requirement || "—"}</strong>
              </div>
            </div>
            {selectedScholarship.eligible_faculties && selectedScholarship.eligible_faculties.length > 0 && (
              <div className="modal-eligibility">
                <strong>Eligible Faculties</strong>
                <p>{selectedScholarship.eligible_faculties.join(", ")}</p>
              </div>
            )}
            {selectedScholarship.eligible_departments && selectedScholarship.eligible_departments.length > 0 && (
              <div className="modal-eligibility">
                <strong>Eligible Departments</strong>
                <p>{selectedScholarship.eligible_departments.join(", ")}</p>
              </div>
            )}
            {selectedScholarship.eligible_levels && selectedScholarship.eligible_levels.length > 0 && (
              <div className="modal-eligibility">
                <strong>Eligible Levels</strong>
                <p>{selectedScholarship.eligible_levels.join(", ")}</p>
              </div>
            )}
            {selectedScholarship.other_requirements && selectedScholarship.other_requirements.length > 0 && (
              <div className="modal-eligibility">
                <strong>Other Requirements</strong>
                <p>{selectedScholarship.other_requirements.join(", ")}</p>
              </div>
            )}
            {selectedScholarship.required_documents && selectedScholarship.required_documents.length > 0 && (
              <div className="modal-eligibility">
                <strong>Required Documents</strong>
                <p>{selectedScholarship.required_documents.join(", ")}</p>
              </div>
            )}
            {selectedScholarship.application_url && (
              <div className="modal-eligibility">
                <strong>Application URL</strong>
                <p><a href={selectedScholarship.application_url} target="_blank" rel="noopener noreferrer">{selectedScholarship.application_url}</a></p>
              </div>
            )}
            {selectedScholarship.logo_url && (
              <div className="modal-eligibility">
                <strong>Logo</strong>
                <p><img src={selectedScholarship.logo_url} alt="Scholarship logo" style={{maxWidth: 100, maxHeight: 100}} /></p>
              </div>
            )}
            {(() => {
              const matchingApplicants = adminApps.filter((a) => a.scholarship_id === selectedScholarship.id);
              const matchingSavers = students.filter((s) => s.saved_scholarships?.some((sv) => sv.scholarship.id === selectedScholarship.id));
              return (
                <>
                  <div className="modal-eligibility" style={{marginTop: 14}}>
                    <strong>Students Applied ({matchingApplicants.length})</strong>
                    {matchingApplicants.length > 0 ? (
                      <div style={{display: "grid", gap: 8, marginTop: 8}}>
                        {matchingApplicants.map((appRow) => (
                          <div key={appRow.id} className="admin-list-row" style={{padding: "8px 10px", background: "#f8fafc", borderRadius: 8, border: "1px solid #e6e8ec"}}>
                            <div style={{minWidth: 0}}>
                              <strong style={{whiteSpace: "normal"}}>{appRow.student.full_name}</strong>
                              <span>
                                {appRow.student.email || "—"}
                                {appRow.student.faculty ? ` · ${appRow.student.faculty}` : ""}
                                {appRow.student.cgpa != null ? ` · CGPA ${appRow.student.cgpa.toFixed(2)}` : ""}
                              </span>
                            </div>
                            <div style={{display: "flex", gap: 6, alignItems: "center"}}>
                              <span className="status-pill">{appRow.application_status.replace("_", " ")}</span>
                              <button
                                className="review-button"
                                onClick={() => {
                                  const fullStudent = students.find((s) => s.id === appRow.student.id);
                                  if (fullStudent) {
                                    setSelectedScholarship(null);
                                    setSelectedStudent(fullStudent);
                                  }
                                }}
                              >
                                View student
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p>No students have applied to this scholarship yet.</p>
                    )}
                  </div>
                  {matchingSavers.length > 0 && (
                    <div className="modal-eligibility" style={{marginTop: 12}}>
                      <strong>Saved by Students ({matchingSavers.length})</strong>
                      <p>{matchingSavers.map((s) => `${s.full_name} (${s.email})`).join(", ")}</p>
                    </div>
                  )}
                </>
              );
            })()}
            <div className="modal-actions">
              {selectedScholarship.verification_status !== "verified" && (
                <button
                  className="button button-outline"
                  disabled={!selectedScholarship.application_url}
                  onClick={() => void updateScholarshipStatus(selectedScholarship, "verified", "active")}
                >
                  Verify &amp; Publish
                </button>
              )}
              {selectedScholarship.verification_status === "verified" && (
                <button
                  className="button button-outline"
                  onClick={() => void updateScholarshipStatus(selectedScholarship, "pending", "draft")}
                >
                  Move to Pending Review
                </button>
              )}
              <button
                className="button button-outline"
                onClick={() => void updateScholarshipStatus(selectedScholarship, "rejected", "archived")}
              >
                Reject &amp; Archive
              </button>
              <button className="button button-primary" onClick={() => setSelectedScholarship(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function PageHeading({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return <div className="page-heading"><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>;
}

function StatCard({ icon, label, value, note, tint }: { icon: React.ReactNode; label: string; value: React.ReactNode; note: string; tint: string }) {
  return <article className="stat-card"><div className={`stat-icon ${tint}`}>{icon}</div><div className="stat-label">{label}</div><div className="stat-value">{value}</div><div className="stat-note">{note}</div></article>;
}

function EmptyState({ title, copy, action }: { title: string; copy: string; action?: React.ReactNode }) {
  return <div className="empty-state"><div className="empty-icon"><Compass size={23} /></div><h3>{title}</h3><p>{copy}</p>{action}</div>;
}

function formatDate(value: string | null) {
  if (!value) return "Not specified";
  return new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric" }).format(new Date(`${value}T00:00:00`));
}

function ProfileCompletionPrompt({ profile, onDismiss, onComplete }: { profile: Profile; onDismiss: () => void; onComplete: () => void }) {
  const missingFields = profile.missing_recommendation_fields;
  if (profile.recommendations_ready || missingFields.length === 0) return null;

  const fieldLabels: Record<string, string> = {
    "Faculty": "Faculty",
    "Department": "Department",
    "Academic level": "Academic level",
    "CGPA": "CGPA",
    "Scholarship interests": "Scholarship interests"
  };

  return (
    <div className="completion-prompt" role="alert">
      <div className="prompt-content">
        <div className="prompt-icon"><AlertCircle size={20} /></div>
        <div className="prompt-text">
          <strong>Complete your profile for better matches</strong>
          <p>Add Faculty, Department, Academic level, CGPA, Scholarship interests to get scholarship recommendations tailored to you.</p>
          <ul className="missing-fields-list">
            {missingFields.map((field) => (
              <li key={field}><span className="field-dot" /> {fieldLabels[field] || field}</li>
            ))}
          </ul>
        </div>
      </div>
      <div className="prompt-actions">
        <button className="button button-primary" onClick={onComplete}><UserRound size={14} /> Complete profile</button>
        <button className="button button-ghost" onClick={onDismiss}><X size={14} /></button>
      </div>
    </div>
  );
}

function TrackButton({ tracked, onTrack, onViewApplications }: { tracked: boolean; onTrack: () => Promise<boolean>; onViewApplications?: () => void }) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [trackedLocally, setTrackedLocally] = useState(tracked);
  const isTracked = tracked || trackedLocally;

  const handleClick = async () => {
    if (isTracked) {
      onViewApplications?.();
      return;
    }
    setIsSubmitting(true);
    try {
      if (await onTrack()) setTrackedLocally(true);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isTracked) {
    return <button className="button button-success" onClick={() => onViewApplications?.()}>Application tracked</button>;
  }

  if (isSubmitting) {
    return <button className="button button-primary" disabled><span className="spinner" /></button>;
  }

  return (
    <button className="button button-primary" onClick={handleClick}>
      Track <BookOpenCheck size={14} />
    </button>
  );
}

export default App;
