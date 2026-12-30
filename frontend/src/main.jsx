import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Pencil, Search, Sun, Moon,
  ImagePlus, Trash2, Save, X,
  Bold, Underline as UnderlineIcon, Link2, Code2, Highlighter,
  AlignLeft, AlignCenter, AlignRight
} from "lucide-react";
import "./style.css";

const API = "";
const api = async (path, options = {}) => {
  const response = await fetch(API + path, {
    credentials: "same-origin",
    ...options,
    headers: {
      ...(options.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...options.headers
    }
  });
  const data = response.status === 204 ? null : await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.detail || data?.error || `Request failed (${response.status})`);
  return data;
};

function App() {
  const [theme, setTheme] = useState(localStorage.getItem("abhxsays-theme") || "light");
  const [page, setPage] = useState(() => {
    if (window.location.pathname === "/" || window.location.pathname === "/blogs") return "blogs";
    if (window.location.pathname === "/admin") return "login";
    return "home";
  });
  const [posts, setPosts] = useState([]);
  const [selected, setSelected] = useState(null);
  const [authenticated, setAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [blogSearchOpen, setBlogSearchOpen] = useState(() => window.matchMedia("(min-width: 761px)").matches);
  const [blogSearch, setBlogSearch] = useState("");
  const [visibleBlogCount, setVisibleBlogCount] = useState(6);
  const loadMoreRef = useRef(null);
  const blogSearchInputRef = useRef(null);
  const blogSearchRef = useRef(null);
  const postsRef = useRef(posts);
  const themeTransitionTimerRef = useRef(null);

  const sortedPosts = useMemo(
    () => [...posts].sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)),
    [posts]
  );
  const filteredBlogs = useMemo(() => {
    const search = blogSearch.trim().toLowerCase();
    if (!search) return sortedPosts;
    return sortedPosts.filter(post => (post.title || firstLine(post.content) || "Untitled note").toLowerCase().includes(search));
  }, [blogSearch, sortedPosts]);
  const visibleBlogs = filteredBlogs.slice(0, visibleBlogCount);
  const desktopSearch = window.matchMedia("(min-width: 761px)").matches;

  const navigateAdmin = (path, nextPage, post = null) => {
    window.history.pushState({}, "", path);
    setSelected(post);
    setPage(nextPage);
  };

  const resolveAdminPath = async path => {
    if (path === "/admin") {
      setSelected(null);
      setPage("dashboard");
      return;
    }
    if (path === "/admin/posts") {
      setSelected(null);
      setPage("list");
      return;
    }
    if (path === "/admin/drafts") {
      setSelected(null);
      setPage("drafts");
      return;
    }
    const editorMatch = path.match(/^\/admin\/editor\/([^/]+)$/);
    if (!editorMatch) {
      window.history.replaceState({}, "", "/admin");
      setSelected(null);
      setPage("dashboard");
      return;
    }
    const slug = decodeURIComponent(editorMatch[1]);
    if (slug === "new") {
      setSelected(null);
      setPage("editor");
      return;
    }
    try {
      const adminPosts = await api("/api/admin/posts");
      const post = adminPosts.find(item => item.slug === slug || String(item.id) === slug);
      if (post) {
        setSelected(post);
        setPage("editor");
      } else {
        window.history.replaceState({}, "", "/admin/posts");
        setSelected(null);
        setPage("list");
      }
    } catch (err) {
      setError(err.message);
      setPage("login");
    }
  };

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("abhxsays-theme", theme);
  }, [theme]);

  const loadPublic = async () => {
    try { setPosts(await api("/api/posts")); }
    catch (e) { setError(e.message); }
  };

  const checkAuth = async () => {
    try {
      await api("/api/auth/me");
      setAuthenticated(true);
    } catch {
      setAuthenticated(false);
      if (window.location.pathname.startsWith("/admin")) setPage("login");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPublic();
    checkAuth();
  }, []);

  useEffect(() => {
    postsRef.current = posts;
  }, [posts]);

  useEffect(() => {
    setVisibleBlogCount(6);
  }, [blogSearch]);

  useEffect(() => {
    if (blogSearchOpen && window.matchMedia("(max-width: 760px)").matches) blogSearchInputRef.current?.focus();
  }, [blogSearchOpen]);

  useEffect(() => {
    const syncBlogSearchToViewport = () => setBlogSearchOpen(window.matchMedia("(min-width: 761px)").matches);
    window.addEventListener("resize", syncBlogSearchToViewport);
    return () => window.removeEventListener("resize", syncBlogSearchToViewport);
  }, []);

  useEffect(() => {
    if (!blogSearchOpen || window.matchMedia("(min-width: 761px)").matches) return;
    const closeOnOutsideClick = event => {
      if (!blogSearchRef.current?.contains(event.target)) setBlogSearchOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, [blogSearchOpen]);

  useEffect(() => {
    if (page !== "blogs" || !loadMoreRef.current || visibleBlogCount >= filteredBlogs.length) return;
    const observer = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting) setVisibleBlogCount(count => Math.min(count + 6, filteredBlogs.length));
    }, { rootMargin: "320px" });
    observer.observe(loadMoreRef.current);
    return () => observer.disconnect();
  }, [page, filteredBlogs.length, visibleBlogCount]);

  useEffect(() => {
    const syncRoute = () => {
      const path = window.location.pathname;
      const currentPosts = postsRef.current;

      if (path === "/blogs") {
        setSelected(null);
        setPage("blogs");
      } else if (path.startsWith("/blogs/")) {
        const slug = decodeURIComponent(path.slice("/blogs/".length));
        const post = currentPosts.find(item => item.slug === slug || String(item.id) === slug);
        if (post) {
          setSelected(post);
          setPage("read");
          window.scrollTo(0, 0);
        }
      } else if (path.startsWith("/admin")) {
        if (authenticated) resolveAdminPath(path);
        else setPage("login");
      } else if (path === "/") {
        setSelected(null);
        window.history.replaceState({}, "", "/blogs");
        setPage("blogs");
      }
    };

    syncRoute();
    window.addEventListener("popstate", syncRoute);
    return () => window.removeEventListener("popstate", syncRoute);
  }, [authenticated]);

  useEffect(() => {
    const path = window.location.pathname;
    if (!path.startsWith("/blogs/")) return;
    const slug = decodeURIComponent(path.slice("/blogs/".length));
    const post = posts.find(item => item.slug === slug || String(item.id) === slug);
    if (post) {
      setSelected(post);
      setPage("read");
    }
  }, [posts]);

  const openAdmin = async () => {
    setError("");
    if (authenticated) {
      setPage("dashboard");
      return;
    }
    setPage("login");
  };

  const logout = async () => {
    try { await api("/api/auth/logout", { method: "POST" }); } catch {}
    setAuthenticated(false);
    setPage("blogs");
    window.history.replaceState({}, "", "/blogs");
  };

  const openPost = (post) => {
    setSelected(post);
    setPage("read");
    window.history.pushState({}, "", `/blogs/${post.slug || post.id}`);
    window.scrollTo(0, 0);
  };

  const toggleTheme = () => {
    const nextTheme = theme === "dark" ? "light" : "dark";
    const root = document.documentElement;
    root.dataset.theme = nextTheme;
    root.dataset.themeTransition = "true";
    setTheme(nextTheme);
    window.clearTimeout(themeTransitionTimerRef.current);
    themeTransitionTimerRef.current = window.setTimeout(() => {
      delete root.dataset.themeTransition;
    }, 220);
  };

  if (loading) return <div className="loading">abhxsays<span>.</span></div>;

  return (
    <div className="app-shell">
      <header className="topbar">
        <button className="wordmark" onClick={() => { setPage("blogs"); setSelected(null); window.history.pushState({}, "", "/blogs"); }}>
          abhxsays<span>.</span>
        </button>
        <div className="top-actions">
          <DateTimeDisplay />
          <button className="icon-button theme-toggle" title="Toggle theme" aria-label="Toggle theme" onClick={toggleTheme}>
            {theme === "dark" ? <Sun size={17}/> : <Moon size={17}/>}
          </button>
        </div>
      </header>

      <main className="main-content">
        {error && <div className="notice error" role="alert">{error}<button aria-label="Dismiss error" onClick={() => setError("")}><X size={14}/></button></div>}

        {page === "home" && (
          <>
            <section className="hero">
              <h1>just abhx, trying to write something..</h1>
            </section>
            <section className="posts-section">
              <button className="browse-posts" onClick={() => { setPage("blogs"); window.history.pushState({}, "", "/blogs"); }}>browse all writing</button>
              {posts.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-mark">∅</div>
                  <h3>Nothing here yet.</h3>
                  <p>New thoughts will find their way here.</p>
                </div>
              ) : (
                <div className="post-list">
                  {sortedPosts.slice(0, 1).map(post => (
                    <button className="post-card" key={post.id} onClick={() => openPost(post)}>
                      <div className="post-card-top">
                        <span className="post-date">{formatDate(post.created_at)}</span>
                      </div>
                      <h2>{post.title || firstLine(post.content) || "Untitled note"}</h2>
                      <p>{preview(post.content)}</p>
                      <span className="read-link">READ MORE →</span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {page === "blogs" && (
          <section className="blogs-page">
            <div className="blogs-heading">
              <h1>thoughtburner..</h1>
              <div ref={blogSearchRef} className={`blog-search ${blogSearchOpen ? "is-open" : ""}`}>
                <input
                  ref={blogSearchInputRef}
                  aria-label="Search blogs by title"
                  placeholder="Search titles..."
                  value={blogSearch}
                  onChange={e => setBlogSearch(e.target.value)}
                  tabIndex={blogSearchOpen ? 0 : -1}
                />
                {blogSearch && <button className="blog-search-clear" aria-label="Clear blog search" onClick={() => setBlogSearch("")}><X size={14}/></button>}
                <button
                  className="blog-search-toggle"
                  aria-label={blogSearchOpen && !desktopSearch ? "Close blog search" : "Search blogs by title"}
                  aria-expanded={blogSearchOpen}
                  onClick={() => {
                    if (desktopSearch) return;
                    setBlogSearchOpen(open => !open);
                    if (blogSearchOpen) setBlogSearch("");
                  }}
                >
                  {blogSearchOpen && !desktopSearch ? <X size={19}/> : <Search size={19}/>}
                </button>
              </div>
            </div>
            <div className="blog-stream">
              {visibleBlogs.map(post => (
                <button className="post-card" key={post.id} onClick={() => openPost(post)}>
                  <div className="post-card-top"><span className="post-date">{formatDate(post.created_at)}</span></div>
                  <h2>{post.title || firstLine(post.content) || "Untitled note"}</h2>
                  <p>{preview(post.content, 320)}</p>
                  <span className="read-link">READ MORE →</span>
                </button>
              ))}
            </div>
            {filteredBlogs.length === 0 && <div className="empty-state blog-empty">{blogSearch ? "No blogs match that title." : "Nothing here yet."}</div>}
            <div className="blog-load-more" ref={loadMoreRef} aria-hidden="true">
              {visibleBlogCount < filteredBlogs.length && <span>Loading more writing...</span>}
            </div>
          </section>
        )}

        {page === "read" && selected && (
          <article className="reader">
            <h1>{selected.title || firstLine(selected.content) || "Untitled note"}</h1>
            <div className="reader-body blog-content"><PostContent content={selected.content}/></div>
            <div className="reader-footer">Written by abhx on {formatWrittenAt(selected.created_at)}</div>
          </article>
        )}

        {page === "login" && <Login onSuccess={() => { setAuthenticated(true); setPage("dashboard"); window.history.pushState({}, "", "/admin"); }} setError={setError}/>}

        {page === "dashboard" && authenticated && (
          <Dashboard
            onLogout={logout}
            onCreate={() => navigateAdmin("/admin/editor/new", "editor")}
            onDrafts={() => navigateAdmin("/admin/drafts", "drafts")}
            onList={() => navigateAdmin("/admin/posts", "list")}
          />
        )}

        {page === "editor" && authenticated && (
          <Editor
            post={selected}
            onCancel={() => navigateAdmin(selected?.published === false ? "/admin/drafts" : "/admin", selected?.published === false ? "drafts" : "dashboard")}
            onSaved={async published => {
              await loadPublic();
              navigateAdmin(published ? "/admin" : "/admin/drafts", published ? "dashboard" : "drafts");
            }}
            setError={setError}
          />
        )}

        {page === "drafts" && authenticated && (
          <AdminList
            draftsOnly
            query={query}
            setQuery={setQuery}
            onEdit={post => navigateAdmin(`/admin/editor/${encodeURIComponent(post.slug || post.id)}`, "editor", post)}
            onPostsChanged={loadPublic}
            setError={setError}
          />
        )}

        {page === "list" && authenticated && (
          <AdminList
            query={query}
            setQuery={setQuery}
            onEdit={post => navigateAdmin(`/admin/editor/${encodeURIComponent(post.slug || post.id)}`, "editor", post)}
            onPostsChanged={loadPublic}
            setError={setError}
          />
        )}
      </main>

      {page === "read" && selected && (
        <img className="corner-image" src="/corner-image.png" alt="" aria-hidden="true" />
      )}

    </div>
  );
}

function DateTimeDisplay() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <time className="date-time" dateTime={now.toISOString()}>
      {now.toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" })}
      <span aria-hidden="true"> · </span>
      {now.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hour12: false })}
    </time>
  );
}

function Login({ onSuccess, setError }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async e => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ username, password })
      });
      onSuccess();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="login-wrap">
      <div className="login-card">
        <h1>Welcome back.</h1>
        <p>Sign in to manage your writing.</p>
        <form onSubmit={submit}>
          <input placeholder="Username" aria-label="Username" value={username} onChange={e => setUsername(e.target.value)} autoComplete="username" required/>
          <input type="password" placeholder="Password" aria-label="Password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" required/>
          <button className="primary-button full-button" disabled={busy}>{busy ? "Signing in..." : "Sign in"}</button>
        </form>
      </div>
    </section>
  );
}

function Dashboard({ onLogout, onCreate, onDrafts, onList }) {
  const [drafts, setDrafts] = useState([]);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState("");
  const [showPasswordChange, setShowPasswordChange] = useState(false);
  useEffect(() => {
    api("/api/admin/posts?published=false").then(setDrafts).catch(() => {});
  }, []);

  const changePassword = async e => {
    e.preventDefault();
    setPasswordBusy(true);
    setPasswordMessage("");
    try {
      await api("/api/auth/password", {
        method: "POST",
        body: JSON.stringify({ current_password: currentPassword, new_password: newPassword })
      });
      setCurrentPassword("");
      setNewPassword("");
      setPasswordMessage("Password updated.");
    } catch (e) {
      setPasswordMessage(e.message);
    } finally {
      setPasswordBusy(false);
    }
  };

  return (
    <section className="admin-area">
      <div className="admin-heading">
        <div><h1>Good to see you.</h1><p>Your writing space is ready.</p></div>
      </div>
      <div className="action-grid">
        <button className="post-card action-card dashboard-action-card" onClick={onCreate}>
          <h2>Add a note</h2><p>Start writing something new.</p>
        </button>
        <button className="post-card action-card dashboard-action-card" onClick={onDrafts}>
          <h2>Drafts</h2><p>{drafts.length ? `${drafts.length} ${drafts.length === 1 ? "draft" : "drafts"} in progress` : "Keep a thought in progress."}</p>
        </button>
        <button className="post-card action-card dashboard-action-card" onClick={onList}>
          <h2>List notes</h2><p>Search and manage your writing.</p>
        </button>
      </div>
      <div className="dashboard-account-actions">
        <button className="password-toggle" aria-expanded={showPasswordChange} onClick={() => setShowPasswordChange(open => !open)}>
          <span>Account</span><strong>{showPasswordChange ? "Close password settings" : "Change password"}</strong>
        </button>
        <button className="logout-button" onClick={onLogout}>Log out</button>
      </div>
      {showPasswordChange && (
        <form className="password-card" onSubmit={changePassword}>
          <div>
            <h2>Change password</h2>
            <p>Use at least 12 characters for a stronger account.</p>
          </div>
          <input type="password" aria-label="Current password" placeholder="Current password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} autoComplete="current-password" required/>
          <input type="password" aria-label="New password" placeholder="New password" value={newPassword} onChange={e => setNewPassword(e.target.value)} autoComplete="new-password" minLength="12" required/>
          <button className="secondary-button" disabled={passwordBusy}>{passwordBusy ? "Updating..." : "Update password"}</button>
          {passwordMessage && <span className="password-message" role="status">{passwordMessage}</span>}
        </form>
      )}
    </section>
  );
}

function Editor({ post, onCancel, onSaved, setError }) {
  const [title, setTitle] = useState(post?.title || "");
  const [slug, setSlug] = useState(post?.slug || "");
  const [content, setContent] = useState(post?.content || "");
  const [selectionToolbar, setSelectionToolbar] = useState(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [images, setImages] = useState(post?.images || []);
  const titleRef = useRef(null);
  const contentRef = useRef(null);
  const selectedRangeRef = useRef(null);

  useEffect(() => {
    const field = titleRef.current;
    if (!field) return;
    field.style.height = "auto";
    field.style.height = `${field.scrollHeight}px`;
  }, [title]);

  useEffect(() => {
    const editor = contentRef.current;
    if (!editor || serializeEditorContent(editor) === content) return;
    editor.innerHTML = contentToEditorHtml(content);
  }, [content]);

  const captureSelection = () => {
    const editor = contentRef.current;
    const selection = window.getSelection();
    if (!editor || !selection?.rangeCount || selection.isCollapsed) {
      selectedRangeRef.current = null;
      setSelectionToolbar(null);
      return;
    }
    const range = selection.getRangeAt(0);
    if (!editor.contains(range.commonAncestorContainer) || !selection.toString().trim()) {
      selectedRangeRef.current = null;
      setSelectionToolbar(null);
      return;
    }
    selectedRangeRef.current = range.cloneRange();
    const bounds = range.getBoundingClientRect();
    const width = Math.min(340, window.innerWidth - 16);
    setSelectionToolbar({
      left: Math.max(8, Math.min(bounds.left + bounds.width / 2 - width / 2, window.innerWidth - width - 8)),
      top: bounds.top > 54 ? bounds.top - 48 : bounds.bottom + 10
    });
  };

  useEffect(() => {
    let frame = 0;
    const updateFromDocumentSelection = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(captureSelection);
    };
    document.addEventListener("selectionchange", updateFromDocumentSelection);
    window.addEventListener("mouseup", updateFromDocumentSelection);
    window.addEventListener("touchend", updateFromDocumentSelection);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("selectionchange", updateFromDocumentSelection);
      window.removeEventListener("mouseup", updateFromDocumentSelection);
      window.removeEventListener("touchend", updateFromDocumentSelection);
    };
  }, []);

  const finishFormat = () => {
    const editor = contentRef.current;
    const range = selectedRangeRef.current;
    if (!editor || !range) return;
    editor.focus();
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    const formattedContent = serializeEditorContent(editor);
    setContent(formattedContent);
    selectedRangeRef.current = null;
    setSelectionToolbar(null);
  };

  const addLink = () => {
    const range = selectedRangeRef.current;
    if (!range) return;
    const closestLink = node => (node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement)?.closest("a.article-link") || null;
    const startLink = closestLink(range.startContainer);
    if (startLink && startLink === closestLink(range.endContainer)) {
      startLink.replaceWith(...startLink.childNodes);
      finishFormat();
      return;
    }
    const url = window.prompt("Website address", "https://");
    if (!url?.trim()) return;
    const link = document.createElement("a");
    link.className = "article-link";
    const cleanedUrl = url.trim();
    link.href = /^(https?:|mailto:|\/|#)/i.test(cleanedUrl) ? cleanedUrl : "#";
    link.target = "_blank";
    link.rel = "noreferrer";
    link.append(range.extractContents());
    range.insertNode(link);
    finishFormat();
  };

  const addCodeBlock = () => {
    const range = selectedRangeRef.current;
    if (!range) return;
    const editor = contentRef.current;
    const selectedCodeBlocks = Array.from(editor.querySelectorAll("pre.code-block")).filter(block => {
      try { return range.intersectsNode(block); } catch { return false; }
    });
    if (selectedCodeBlocks.length) {
      selectedCodeBlocks.forEach(block => block.replaceWith(...block.childNodes));
      finishFormat();
      return;
    }
    const selectedText = range.toString();
    const pre = document.createElement("pre");
    pre.className = "code-block";
    const code = document.createElement("code");
    code.textContent = selectedText;
    pre.append(code);
    const parentBlock = range.startContainer.nodeType === Node.ELEMENT_NODE
      ? range.startContainer.closest(".text-block, p, div")
      : range.startContainer.parentElement?.closest(".text-block, p, div");
    if (["left", "center", "right"].includes(parentBlock?.style.textAlign)) {
      pre.style.textAlign = parentBlock.style.textAlign;
    }
    range.deleteContents();
    range.insertNode(pre);
    finishFormat();
  };

  const wrapSelection = tagName => {
    const range = selectedRangeRef.current;
    if (!range) return;
    const closestFormat = node => {
      const element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
      return element?.closest(tagName) || null;
    };
    const startFormat = closestFormat(range.startContainer);
    const endFormat = closestFormat(range.endContainer);
    if (startFormat && startFormat === endFormat) {
      startFormat.replaceWith(...startFormat.childNodes);
    } else {
      const fragment = range.extractContents();
      fragment.querySelectorAll(tagName).forEach(existing => {
        while (existing.firstChild) existing.parentNode.insertBefore(existing.firstChild, existing);
        existing.remove();
      });
      const wrapper = document.createElement(tagName);
      if (tagName === "mark") wrapper.className = "text-highlight";
      wrapper.append(fragment);
      range.insertNode(wrapper);
    }
    finishFormat();
  };

  const alignSelection = alignment => {
    const editor = contentRef.current;
    const range = selectedRangeRef.current;
    if (!editor || !range) return;
    const blocks = Array.from(editor.querySelectorAll(".text-block, .code-block")).filter(block => {
      try { return range.intersectsNode(block); } catch { return false; }
    });
    const reset = blocks.length > 0 && blocks.every(block => block.style.textAlign === alignment);
    blocks.forEach(block => { block.style.textAlign = reset ? "" : alignment; });
    finishFormat();
  };

  const upload = async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError("");
    try {
      const form = new FormData();
      form.append("file", file);
      const result = await api("/api/admin/uploads", { method: "POST", body: form });
      const marker = `[[image:${result.url}]]`;
      setContent(old => old + marker);
      setImages(old => [...old, result.url]);
    } catch (err) { setError(err.message); }
    finally { setUploading(false); e.target.value = ""; }
  };

  const save = async published => {
    const currentContent = contentRef.current ? serializeEditorContent(contentRef.current) : content;
    setContent(currentContent);
    if (!currentContent.trim() && !title.trim()) { setError("Add a title or write something before saving a draft."); return; }
    setBusy(true);
    setError("");
    try {
      const data = { title, slug, content: currentContent, images, published };
      await api(post ? `/api/admin/posts/${post.id}` : "/api/admin/posts", {
        method: post ? "PUT" : "POST",
        body: JSON.stringify(data)
      });
      await onSaved(published);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  return (
    <section className="editor-area editor-page">
      <div className="editor-card editor-article">
        <textarea ref={titleRef} rows={1} className="title-input editor-title" aria-label="Blog title" placeholder="A title, if you need one..." value={title} onChange={e => setTitle(e.target.value)} spellCheck="false"/>
        <input className="slug-input editor-slug" aria-label="Blog URL slug" placeholder="slug-for-your-blog" value={slug} onChange={e => setSlug(e.target.value)}/>
        {selectionToolbar && (
          <div
            className="selection-tools"
            role="toolbar"
            aria-label="Format selected text"
            style={{ left: selectionToolbar.left, top: selectionToolbar.top }}
            onMouseDown={e => e.preventDefault()}
          >
            <button type="button" title="Bold (toggle)" aria-label="Bold (toggle)" onClick={() => wrapSelection("strong")}><Bold size={16}/></button>
            <button type="button" title="Underline (toggle)" aria-label="Underline (toggle)" onClick={() => wrapSelection("u")}><UnderlineIcon size={16}/></button>
            <button className="highlight-tool" type="button" title="Highlight text (toggle)" aria-label="Highlight text (toggle)" onClick={() => wrapSelection("mark")}><Highlighter size={16}/></button>
            <button type="button" title="Link (toggle)" aria-label="Link (toggle)" onClick={addLink}><Link2 size={16}/></button>
            <button type="button" title="Code block (toggle)" aria-label="Code block (toggle)" onClick={addCodeBlock}><Code2 size={16}/></button>
            <span className="selection-tools-divider" aria-hidden="true" />
            <button type="button" title="Align left" aria-label="Align left" onClick={() => alignSelection("left")}><AlignLeft size={16}/></button>
            <button type="button" title="Align center" aria-label="Align center" onClick={() => alignSelection("center")}><AlignCenter size={16}/></button>
            <button type="button" title="Align right" aria-label="Align right" onClick={() => alignSelection("right")}><AlignRight size={16}/></button>
          </div>
        )}
        <div
          ref={contentRef}
          className="writing-area editor-body blog-content"
          aria-label="Blog content"
          data-placeholder="Start with a thought... Write freely."
          contentEditable
          suppressContentEditableWarning
          onInput={e => setContent(serializeEditorContent(e.currentTarget))}
          onMouseUp={captureSelection}
          onKeyUp={captureSelection}
          onBlur={e => {
            if (e.relatedTarget?.closest?.(".selection-tools")) return;
            setSelectionToolbar(null);
            selectedRangeRef.current = null;
          }}
          onKeyDown={e => {
            if (e.key === "Escape") { setSelectionToolbar(null); selectedRangeRef.current = null; }
            if (e.key === "Enter" && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) {
              e.preventDefault();
              const selection = window.getSelection();
              if (!selection?.rangeCount) return;
              const range = selection.getRangeAt(0);
              if (!e.currentTarget.contains(range.commonAncestorContainer)) return;
              range.deleteContents();
              const newline = document.createTextNode("\n");
              range.insertNode(newline);
              range.setStartAfter(newline);
              range.collapse(true);
              selection.removeAllRanges();
              selection.addRange(range);
              setContent(serializeEditorContent(e.currentTarget));
            }
          }}
          spellCheck="false"
        />
        <div className="editor-bottom editor-tools">
          <label className="upload-button">
            <ImagePlus size={16}/> {uploading ? "Uploading..." : "Attach image"}
            <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={upload} disabled={uploading}/>
          </label>
        </div>
        {images.length > 0 && <div className="attached-list">{images.length} image(s) attached</div>}
      </div>
      <div className="editor-actions">
        <button className="secondary-button" onClick={onCancel}>Cancel</button>
        <button className="secondary-button" onClick={() => save(false)} disabled={busy || uploading}>{busy ? "Saving..." : "Save draft"}</button>
        <button className="primary-button" onClick={() => save(true)} disabled={busy || uploading}><Save size={15}/>{busy ? "Saving..." : "Publish note"}</button>
      </div>
    </section>
  );
}

function AdminList({ query, setQuery, onEdit, onPostsChanged, setError, draftsOnly = false }) {
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);

  const refresh = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ q: query });
      if (draftsOnly) params.set("published", "false");
      setPosts(await api("/api/admin/posts?" + params.toString()));
    }
    catch (e) { setError(e.message); }
    finally { setLoading(false); }
  };

  useEffect(() => {
    const timer = setTimeout(refresh, 250);
    return () => clearTimeout(timer);
  }, [query]);

  const remove = async post => {
    if (!window.confirm("Delete this note permanently?")) return;
    try {
      await api(`/api/admin/posts/${post.id}`, { method: "DELETE" });
      await Promise.all([refresh(), onPostsChanged()]);
    } catch (e) { setError(e.message); }
  };

  return (
    <section className="list-area">
      <div className="list-heading"><h1>{draftsOnly ? "Drafts." : "All notes."}</h1></div>
      <div className="search-box"><Search size={17}/><input aria-label={draftsOnly ? "Search drafts" : "Search notes"} value={query} onChange={e => setQuery(e.target.value)} placeholder={draftsOnly ? "Search drafts..." : "Search titles and text..."}/>{query && <button aria-label="Clear search" onClick={() => setQuery("")}><X size={15}/></button>}</div>
      {loading ? <div className="empty-state">Searching...</div> : posts.length === 0 ? <div className="empty-state">{draftsOnly ? "No drafts yet." : "No matching notes."}</div> : (
        <div className="admin-post-list">
          {posts.map(post => (
            <div className="admin-post-row" key={post.id}>
              <button className="admin-post-main" onClick={() => onEdit(post)}>
                <span className="post-date">{formatDate(post.updated_at)}</span>
                <strong>{post.title || firstLine(post.content) || "Untitled note"}</strong>
                <span>{preview(post.content)}</span>
              </button>
              <div className="row-actions">
                <button className="icon-button" title="Edit" aria-label={`Edit ${post.title || "note"}`} onClick={() => onEdit(post)}><Pencil size={15}/></button>
                <button className="icon-button danger-button" title="Delete" aria-label={`Delete ${post.title || "note"}`} onClick={() => remove(post)}><Trash2 size={15}/></button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function PostContent({ content }) {
  const parts = normalizeCodeContent(content || "").split(/(\[\[image:.*?\]\]|\[\[code(?::(?:left|center|right))?\]\][\s\S]*?\[\[\/code\]\]|\[\[align:(?:left|center|right)\]\][\s\S]*?\[\[\/align\]\])/g);
  return parts.map((part, index) => {
    const imageMatch = part.match(/^\[\[image:(.*?)\]\]$/);
    if (imageMatch) return <img className="article-image" key={index} src={imageMatch[1]} alt="Attached to note" loading="lazy"/>;
    const codeMatch = part.match(/^\[\[code(?::(left|center|right))?\]\]([\s\S]*?)\[\[\/code\]\]$/);
    if (codeMatch) return <pre className="code-block" key={index} style={codeMatch[1] ? { textAlign: codeMatch[1] } : undefined}><code>{renderInlineContent(codeMatch[2].replace(/^\n+|\n+$/g, ""), `code-${index}`)}</code></pre>;
    const alignMatch = part.match(/^\[\[align:(left|center|right)\]\]([\s\S]*?)\[\[\/align\]\]$/);
    if (alignMatch) return <p className="text-block" key={index} style={{ textAlign: alignMatch[1] }}>{renderInlineContent(alignMatch[2], `align-${index}`)}</p>;
    if (!part) return null;
    return <p className="text-block" key={index}>{renderInlineContent(part, `text-${index}`)}</p>;
  });
}

function renderInlineContent(value, keyPrefix) {
  const pieces = value.split(/(\[\[(?:link|bold|underline|highlight):.*?\]\])/g);
  return pieces.map((piece, index) => {
    const key = `${keyPrefix}-${index}`;
    const link = piece.match(/^\[\[link:(.*?)\|(.*?)\]\]$/);
    if (link) {
      let href = "#";
      let label = "Link";
      try { href = decodeURIComponent(link[1]); } catch {}
      try { label = decodeURIComponent(link[2]); } catch {}
      if (!/^(https?:|mailto:|\/|#)/i.test(href)) href = "#";
      return <a className="article-link" href={href} key={key} target="_blank" rel="noreferrer">{label}</a>;
    }
    const bold = piece.match(/^\[\[bold:(.*?)\]\]$/);
    if (bold) {
      let text = "";
      try { text = decodeURIComponent(bold[1]); } catch {}
      return <strong key={key}>{renderInlineContent(text, key)}</strong>;
    }
    const underline = piece.match(/^\[\[underline:(.*?)\]\]$/);
    if (underline) {
      let text = "";
      try { text = decodeURIComponent(underline[1]); } catch {}
      return <u key={key}>{renderInlineContent(text, key)}</u>;
    }
    const highlight = piece.match(/^\[\[highlight:(.*?)\]\]$/);
    if (highlight) {
      let text = "";
      try { text = decodeURIComponent(highlight[1]); } catch {}
      return <mark className="text-highlight" key={key}>{renderInlineContent(text, key)}</mark>;
    }
    return piece;
  });
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function normalizeCodeContent(value) {
  value = value.replace(/\[\[(?:bold|underline):(.*?)\]\]/g, (marker, encoded) => {
    try {
      const decoded = decodeURIComponent(encoded);
      return /\[\[code(?::(?:left|center|right))?\]\]/.test(decoded) ? decoded : marker;
    } catch {
      return marker;
    }
  });
  value = value.replace(/\[\[align:(left|center|right)\]\]([\s\S]*?)\[\[\/align\]\]/g, (marker, alignment, body) => {
    if (!/\[\[code(?::(?:left|center|right))?\]\]/.test(body)) return marker;
    return body.replace(/\[\[code\]\]/g, `[[code:${alignment}]]`);
  });
  const tokens = /\[\[code(?::(?:left|center|right))?\]\]|\[\[\/code\]\]/g;
  let depth = 0;
  let cursor = 0;
  let result = "";
  let match;
  while ((match = tokens.exec(value))) {
    result += value.slice(cursor, match.index);
    const opening = match[0] !== "[[/code]]";
    if (opening) {
      if (!depth) result += match[0];
      depth += 1;
    } else if (depth) {
      depth -= 1;
      if (!depth) result += match[0];
    } else result += match[0];
    cursor = tokens.lastIndex;
  }
  return result + value.slice(cursor);
}

function contentToEditorHtml(content) {
  const parts = normalizeCodeContent(content || "").split(/(\[\[image:.*?\]\]|\[\[code(?::(?:left|center|right))?\]\][\s\S]*?\[\[\/code\]\]|\[\[align:(?:left|center|right)\]\][\s\S]*?\[\[\/align\]\])/g);
  return parts.map(part => {
    const image = part.match(/^\[\[image:(.*?)\]\]$/);
    if (image) return `<img class="article-image" src="${escapeHtml(image[1])}" alt="Attached to note">`;
    const code = part.match(/^\[\[code(?::(left|center|right))?\]\]([\s\S]*?)\[\[\/code\]\]$/);
    if (code) return `<pre class="code-block"${code[1] ? ` style="text-align:${code[1]}"` : ""}><code>${inlineContentToHtml(code[2].replace(/^\n+|\n+$/g, ""))}</code></pre>`;
    const align = part.match(/^\[\[align:(left|center|right)\]\]([\s\S]*?)\[\[\/align\]\]$/);
    if (align) return `<p class="text-block" style="text-align:${align[1]}">${inlineContentToHtml(align[2])}</p>`;
    if (!part) return "";
    return `<p class="text-block">${inlineContentToHtml(part)}</p>`;
  }).join("");
}

function inlineContentToHtml(value) {
  return value.split(/(\[\[(?:link|bold|underline|highlight):.*?\]\])/g).map(piece => {
    const link = piece.match(/^\[\[link:(.*?)\|(.*?)\]\]$/);
    if (link) {
      let href = "#";
      let label = "Link";
      try { href = decodeURIComponent(link[1]); } catch {}
      try { label = decodeURIComponent(link[2]); } catch {}
      if (!/^(https?:|mailto:|\/|#)/i.test(href)) href = "#";
      return `<a class="article-link" href="${escapeHtml(href)}" target="_blank" rel="noreferrer">${escapeHtml(label)}</a>`;
    }
    const bold = piece.match(/^\[\[bold:(.*?)\]\]$/);
    if (bold) {
      let text = "";
      try { text = decodeURIComponent(bold[1]); } catch {}
      return `<strong>${inlineContentToHtml(text)}</strong>`;
    }
    const underline = piece.match(/^\[\[underline:(.*?)\]\]$/);
    if (underline) {
      let text = "";
      try { text = decodeURIComponent(underline[1]); } catch {}
      return `<u>${inlineContentToHtml(text)}</u>`;
    }
    const highlight = piece.match(/^\[\[highlight:(.*?)\]\]$/);
    if (highlight) {
      let text = "";
      try { text = decodeURIComponent(highlight[1]); } catch {}
      return `<mark class="text-highlight">${inlineContentToHtml(text)}</mark>`;
    }
    return escapeHtml(piece);
  }).join("");
}

function serializeEditorContent(root) {
  const serialize = node => {
    if (node.nodeType === Node.TEXT_NODE) return node.nodeValue || "";
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    const tag = node.tagName;
    if (tag === "BR") return "\n";
    if (tag === "IMG") return `[[image:${node.getAttribute("src") || ""}]]`;
    if (tag === "PRE") {
      const alignment = ["left", "center", "right"].includes(node.style.textAlign) ? `:${node.style.textAlign}` : "";
      const codeContent = Array.from(node.childNodes).map(serialize).join("");
      return `[[code${alignment}]]\n${codeContent}\n[[/code]]`;
    }
    if (["STRONG", "B", "U", "A", "MARK"].includes(tag) && node.querySelector("pre.code-block")) {
      return Array.from(node.childNodes).map(serialize).join("");
    }
    if (tag === "STRONG" || tag === "B") return `[[bold:${encodeURIComponent(Array.from(node.childNodes).map(serialize).join(""))}]]`;
    if (tag === "U") return `[[underline:${encodeURIComponent(Array.from(node.childNodes).map(serialize).join(""))}]]`;
    if (tag === "MARK" && node.classList.contains("text-highlight")) return `[[highlight:${encodeURIComponent(Array.from(node.childNodes).map(serialize).join(""))}]]`;
    if (tag === "A" && node.classList.contains("article-link")) {
      return `[[link:${encodeURIComponent(node.getAttribute("href") || "#")}|${encodeURIComponent(node.textContent || "Link")}]]`;
    }
    if (tag === "P" && ["left", "center", "right"].includes(node.style.textAlign)) {
      if (node.querySelector("pre.code-block")) {
        return Array.from(node.childNodes).map(serialize).join("");
      }
      const alignedText = Array.from(node.childNodes).map(serialize).join("");
      return `[[align:${node.style.textAlign}]]${alignedText}[[/align]]`;
    }
    return Array.from(node.childNodes).map(serialize).join("");
  };
  return Array.from(root.childNodes).map(serialize).join("");
}

function firstLine(text = "") {
  return preview(text, 10000).split("\n").map(x => x.trim()).find(Boolean) || "";
}
function preview(text = "", limit = 150) {
  const plainText = String(text)
    .replace(/\[\[image:.*?\]\]/g, " ")
    .replace(/\[\[code(?::(?:left|center|right))?\]\]([\s\S]*?)\[\[\/code\]\]/g, "$1 ")
    .replace(/\[\[align:(?:left|center|right)\]\]([\s\S]*?)\[\[\/align\]\]/g, "$1 ")
    .replace(/\[\[(?:bold|underline|highlight):((?:%[\da-f]{2}|[^\]])*)\]\]/gi, (_, value) => {
      try { return decodeURIComponent(value); } catch { return value; }
    })
    .replace(/\[\[link:([^|]*)\|([^\]]*)\]\]/g, (_, _href, label) => {
      try { return decodeURIComponent(label); } catch { return label; }
    })
    .replace(/\[\[\/?(?:code|align)(?::(?:left|center|right))?\]\]/g, " ");
  return plainText.replace(/\s+/g, " ").trim().slice(0, limit);
}
function formatDate(value) {
  if (!value) return "";
  return new Date(value).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}
function formatWrittenAt(value) {
  if (!value) return "";
  const date = new Date(value);
  const datePart = date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  const timePart = date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
  return `${datePart} ${timePart}`;
}

createRoot(document.getElementById("root")).render(<App/>);
