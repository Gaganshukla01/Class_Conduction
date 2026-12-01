import React, { useState, useRef, useEffect, useContext } from "react";
import {
  Play,
  Download,
  Copy,
  Code,
  Palette,
  RefreshCw,
  Terminal,
  Eye,
  EyeOff,
  Maximize2,
  Minimize2,
  Save,
  ExternalLink,
  FileText,
  FolderOpen,
  CodeSquare,
  X,
  Square,
} from "lucide-react";
import { toast } from "react-toastify";
import { AppContent } from "../context/Context";
import axios from "axios";
import CodeProjectsModal from "../components/CodeModal.jsx";
import useNavOffset from "../hooks/useNavOffset";
import {
  runJavaScript,
  runPython,
  runRemote,
  formatResult,
  cancelAll,
} from "../utils/codeRunner";
import {
  handleEditorKey,
  getCompletions,
  applyCompletion,
  getCaretCoordinates,
} from "../utils/editorTools";
const CodeEditor = () => {
  const { userData, backend_url } = useContext(AppContent);
  useNavOffset(); // the site navbar sits above this page: size the editor to (viewport - navbar)
  const [activeLanguage, setActiveLanguage] = useState("javascript");
  const [codes, setCodes] = useState({
    javascript: "",
    python: "",
    html: "",
    css: "",
    cpp: "",
    java: "",
  });
  const [output, setOutput] = useState("");
  const [outputIsError, setOutputIsError] = useState(false);
  const [stdin, setStdin] = useState("");
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [cursorPosition, setCursorPosition] = useState(0);
  const [suggestIndex, setSuggestIndex] = useState(0);
  const completionRef = useRef(null); // { from, to } range the chosen suggestion replaces
  // Python input(): the program pauses here and the user types the answer in the console
  const [awaitingInput, setAwaitingInput] = useState(false);
  const [consoleInput, setConsoleInput] = useState("");
  const awaitingRef = useRef(false);
  const typedInputsRef = useRef([]);
  const consoleInputRef = useRef(null);
  const [theme, setTheme] = useState("dark");
  const [showOutput, setShowOutput] = useState(true);
  const [isOutputMaximized, setIsOutputMaximized] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const textareaRef = useRef(null);
  const previewRef = useRef(null);
  const [isRunning, setIsRunning] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [fileName, setFileName] = useState("");
  const [suggestionPosition, setSuggestionPosition] = useState({
    top: 0,
    left: 0,
  });

  // modal states
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedSavedProject, setSelectedProject] = useState(null);
  const [savedCode, setSavedCode] = useState("");
  const [savedlanguage, setSavedLanguage] = useState("javascript");
  const [savedProjectId, setSavedProjectId] = useState();
  const [isSaveModalOpen, setIsSaveModalOpen] = useState(false);

  // Lock body scroll when any modal is open
  useEffect(() => {
    if (isSaveModalOpen || isModalOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "unset";
    }

    return () => {
      document.body.style.overflow = "unset";
    };
  }, [isSaveModalOpen, isModalOpen]);

  const handleSelectProject = (project) => {
    setSelectedProject(project);
    setSavedCode(project.code);
    setSavedLanguage(project.language);
    setSavedProjectId(project.id);
    setFileName(project.title);
  };

  // to set selcetd save code and language when modal opens
  useEffect(() => {
    setActiveLanguage(savedlanguage ? savedlanguage : "javascript");
    setCodes((prevCodes) => ({
      ...prevCodes,
      [savedlanguage]: savedCode,
    }));
  }, [selectedSavedProject]);

  const handleOpenModal = () => {
    setIsModalOpen(true);
  };

  // Get current code for active language
  const currentCode = codes[activeLanguage];

  // Language configurations with syntax highlighting patterns
  const languages = {
    javascript: {
      name: "JavaScript",
      keywords: [
        "function",
        "const",
        "let",
        "var",
        "if",
        "else",
        "for",
        "while",
        "do",
        "switch",
        "case",
        "default",
        "return",
        "break",
        "continue",
        "try",
        "catch",
        "finally",
        "throw",
        "class",
        "extends",
        "import",
        "export",
        "async",
        "await",
        "Promise",
        "console",
        "document",
        "window",
        "addEventListener",
        "getElementById",
        "querySelector",
        "createElement",
        "appendChild",
        "innerHTML",
        "textContent",
      ],
      color: "bg-yellow-500",
    },
    python: {
      name: "Python",
      keywords: [
        "def",
        "class",
        "if",
        "elif",
        "else",
        "for",
        "while",
        "in",
        "not",
        "and",
        "or",
        "import",
        "from",
        "return",
        "yield",
        "try",
        "except",
        "finally",
        "with",
        "as",
        "pass",
        "break",
        "continue",
        "print",
        "input",
        "len",
        "range",
        "enumerate",
        "zip",
        "map",
        "filter",
        "lambda",
        "list",
        "dict",
        "set",
        "tuple",
        "str",
        "int",
        "float",
        "bool",
        "open",
        "read",
        "write",
        "append",
      ],
      color: "bg-blue-500",
    },
    html: {
      name: "HTML",
      keywords: [
        "html",
        "head",
        "title",
        "body",
        "div",
        "span",
        "p",
        "a",
        "img",
        "ul",
        "ol",
        "li",
        "h1",
        "h2",
        "h3",
        "h4",
        "h5",
        "h6",
        "form",
        "input",
        "button",
        "textarea",
        "select",
        "option",
        "table",
        "tr",
        "td",
        "th",
        "thead",
        "tbody",
        "nav",
        "header",
        "footer",
        "main",
        "section",
        "article",
        "aside",
        "meta",
        "link",
        "script",
        "style",
        "br",
        "hr",
        "strong",
        "em",
        "code",
        "pre",
        "blockquote",
      ],
      color: "bg-orange-500",
    },
    css: {
      name: "CSS",
      keywords: [
        "color",
        "background",
        "margin",
        "padding",
        "border",
        "width",
        "height",
        "font-size",
        "font-family",
        "text-align",
        "display",
        "position",
        "top",
        "left",
        "right",
        "bottom",
        "float",
        "clear",
        "overflow",
        "z-index",
        "opacity",
        "transform",
        "transition",
        "animation",
        "hover",
        "focus",
        "active",
        "visited",
        "flex",
        "grid",
        "align-items",
        "justify-content",
        "flex-direction",
        "flex-wrap",
        "gap",
        "box-shadow",
        "border-radius",
        "linear-gradient",
        "rgba",
        "px",
        "em",
        "rem",
        "vh",
        "vw",
        "auto",
        "none",
        "block",
        "inline",
        "inline-block",
        "relative",
        "absolute",
        "fixed",
        "sticky",
      ],
      color: "bg-purple-500",
    },
    cpp: {
      name: "C++",
      keywords: [
        "include",
        "using",
        "namespace",
        "std",
        "int",
        "char",
        "float",
        "double",
        "bool",
        "void",
        "string",
        "vector",
        "map",
        "set",
        "pair",
        "queue",
        "stack",
        "if",
        "else",
        "for",
        "while",
        "do",
        "switch",
        "case",
        "default",
        "break",
        "continue",
        "return",
        "class",
        "struct",
        "public",
        "private",
        "protected",
        "virtual",
        "const",
        "static",
        "template",
        "typename",
        "auto",
        "new",
        "delete",
        "try",
        "catch",
        "throw",
        "cout",
        "cin",
        "endl",
        "main",
        "sizeof",
        "nullptr",
      ],
      color: "bg-green-500",
    },
    java: {
      name: "Java",
      keywords: [
        "public",
        "private",
        "protected",
        "static",
        "final",
        "abstract",
        "class",
        "interface",
        "extends",
        "implements",
        "import",
        "package",
        "void",
        "int",
        "String",
        "boolean",
        "char",
        "double",
        "float",
        "long",
        "short",
        "byte",
        "if",
        "else",
        "for",
        "while",
        "do",
        "switch",
        "case",
        "default",
        "break",
        "continue",
        "return",
        "try",
        "catch",
        "finally",
        "throw",
        "throws",
        "new",
        "this",
        "super",
        "null",
        "true",
        "false",
        "System",
        "out",
        "println",
        "print",
        "Scanner",
        "ArrayList",
        "HashMap",
        "main",
      ],
      color: "bg-red-500",
    },
  };

  // Handle input change
  // Quick-insert for the phone symbol bar: puts text at the cursor and keeps the keyboard open.
  const insertText = (text) => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart ?? currentCode.length;
    const end = el.selectionEnd ?? start;
    const next = currentCode.slice(0, start) + text + currentCode.slice(end);
    setCodes((prev) => ({ ...prev, [activeLanguage]: next }));
    requestAnimationFrame(() => {
      el.focus();
      el.selectionStart = el.selectionEnd = start + text.length;
    });
  };

  // Writes a new editor state (value + selection). Uses the browser's own text insertion where
  // possible so Ctrl+Z / Ctrl+Y keep working like in a normal editor.
  const applyEdit = (next, prev) => {
    const el = textareaRef.current;
    if (!el) return;
    let p = 0;
    const maxP = Math.min(prev.value.length, next.value.length);
    while (p < maxP && prev.value[p] === next.value[p]) p++;
    let q = 0;
    const maxQ = Math.min(prev.value.length, next.value.length) - p;
    while (q < maxQ && prev.value[prev.value.length - 1 - q] === next.value[next.value.length - 1 - q]) q++;
    const removed = prev.value.length - p - q;
    const inserted = next.value.slice(p, next.value.length - q);
    let done = false;
    try {
      el.focus();
      el.setSelectionRange(p, p + removed);
      if (inserted) done = document.execCommand("insertText", false, inserted);
      else if (removed) done = document.execCommand("delete");
      else done = true;
    } catch (_) {
      done = false;
    }
    if (!done || el.value !== next.value) {
      // fallback (older browsers): plain state update, undo history is lost for this step
      setCodes((prevCodes) => ({ ...prevCodes, [activeLanguage]: next.value }));
    }
    requestAnimationFrame(() => {
      const node = textareaRef.current;
      if (!node) return;
      node.setSelectionRange(next.start, next.end);
    });
  };

  const hideSuggestions = () => {
    setShowSuggestions(false);
    completionRef.current = null;
  };

  // Look at the text before the caret and (re)build the suggestion list
  const refreshSuggestions = (value, caret, force = false) => {
    const el = textareaRef.current;
    const found = getCompletions({ value, caret, lang: activeLanguage, force });
    if (!found || !el) {
      hideSuggestions();
      return;
    }
    completionRef.current = { from: found.from, to: found.to };
    const c = getCaretCoordinates(el, found.from);
    const popupW = 280;
    const popupH = Math.min(found.items.length, 8) * 30 + 12;
    let left = c.left - el.scrollLeft + 16;
    let top = c.top - el.scrollTop + c.height + 2;
    left = Math.max(4, Math.min(left, el.clientWidth - popupW - 8));
    if (top + popupH > el.clientHeight) top = Math.max(4, c.top - el.scrollTop - popupH - 2);
    setSuggestionPosition({ top, left });
    setSuggestions(found.items);
    setSuggestIndex(0);
    setShowSuggestions(true);
  };

  const handleInputChange = (e) => {
    const value = e.target.value;
    const cursorPos = e.target.selectionStart;

    setCodes((prev) => ({
      ...prev,
      [activeLanguage]: value,
    }));
    setCursorPosition(cursorPos);

    const type = e.nativeEvent && e.nativeEvent.inputType;
    if (type && type.startsWith("delete") && type !== "deleteContentBackward") {
      hideSuggestions();
    } else {
      refreshSuggestions(value, cursorPos);
    }
  };

  // Accept a suggestion (click, Enter or Tab)
  const handleSuggestionClick = (item) => {
    const el = textareaRef.current;
    if (!el || !completionRef.current || !item) return;
    const prev = { value: el.value, start: el.selectionStart, end: el.selectionEnd };
    const next = applyCompletion({ value: prev.value, caret: prev.start }, completionRef.current, item);
    hideSuggestions();
    applyEdit(next, prev);
  };

  // Clear current language code
  const clearCode = () => {
    setCodes((prev) => ({
      ...prev,
      [activeLanguage]: "",
    }));
    setOutput("");
    setShowSuggestions(false);
    if (activeLanguage === "html" || activeLanguage === "css") {
      setShowPreview(false);
    }
  };

  // Save code (using memory storage as per restrictions)
  const saveCodeToBackend = async () => {
    if (!currentCode.trim()) {
      toast.warning("No code to save. Please write some code first.");
      return;
    }

    if (!fileName.trim()) {
      toast.warning("Please enter a file name.");
      return;
    }

    setIsSaving(true);

    try {
      const newProject = {
        _id: savedProjectId,
        code: currentCode,
        userId: userData.userId,
        title: fileName,
        language: activeLanguage,
        timestamp: new Date().toISOString(),
        filename: `${fileName}.${
          activeLanguage === "javascript"
            ? "js"
            : activeLanguage === "python"
              ? "py"
              : activeLanguage === "html"
                ? "html"
                : activeLanguage === "css"
                  ? "css"
                  : activeLanguage === "cpp"
                    ? "cpp"
                    : "java"
        }`,
      };

      const response = await axios.post(
        `${backend_url}/api/codesave/save`,
        newProject
      );

      setTimeout(() => {
        toast.success(response.data.message);
        setOutput("");
        setSavedProjectId("");
        setSavedCode("");
        setSavedLanguage();
        setFileName("");
        setIsSaving(false);
        setIsSaveModalOpen(false); // Close the save modal
      }, 1000);
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to save");
      console.error("Save failed:", error);
      setIsSaving(false);
    }
  };
  const getFileExtension = (language) => {
    const extensions = {
      javascript: "js",
      python: "py",
      html: "html",
      css: "css",
      cpp: "cpp",
      java: "java",
    };
    return extensions[language] || "txt";
  };

  // HTML + CSS + JavaScript tabs combined into one preview document
  const renderHTMLCSS = () => {
    const htmlCode = codes.html || "";
    const cssTag = codes.css
      ? `<style>${codes.css.replace(/<\/style/gi, "<\\/style")}</style>`
      : "";
    const jsTag = codes.javascript
      ? `<script>${codes.javascript.replace(/<\/script/gi, "<\\/script")}</script>`
      : "";

    if (!/<html[\s>]/i.test(htmlCode)) {
      return `<!DOCTYPE html><html><head><meta charset="utf-8">${cssTag}</head><body>${htmlCode}${jsTag}</body></html>`;
    }
    // function replacers: a plain string would treat "$&" / "$1" in user code specially
    let doc = htmlCode;
    if (cssTag) {
      doc = /<\/head>/i.test(doc)
        ? doc.replace(/<\/head>/i, () => `${cssTag}</head>`)
        : doc.replace(/<html[^>]*>/i, (m) => `${m}<head>${cssTag}</head>`);
    }
    if (jsTag) {
      doc = /<\/body>/i.test(doc)
        ? doc.replace(/<\/body>/i, () => `${jsTag}</body>`)
        : doc + jsTag;
    }
    return doc;
  };

  // ---------------------------------------------------------------------
  // Code execution (real):
  //   JavaScript -> sandboxed Web Worker        Python -> Pyodide (real CPython)
  //   Java / C++ -> your code-runner service via the backend
  //   HTML / CSS -> live preview (HTML + CSS + the JavaScript tab together)
  // ---------------------------------------------------------------------
  const STDIN_LANGS = ["javascript", "python", "java", "cpp"];
  const PREVIEW_LANGS = ["html", "css", "javascript"];
  const usesPageApis = (code) =>
    /\b(document|window|localStorage|sessionStorage|getElementById|querySelector)\b/.test(code);

  // One pass of a Python program. When the program calls input() and there is no value left, it stops
  // and shows the prompt; once the user answers, the program is replayed with the answers so far.
  const runPythonStep = async () => {
    const result = await runPython(currentCode, stdin, {
      inputs: typedInputsRef.current,
      onStatus: (text) => setOutput(`⏳ ${text}\n`),
    });
    if (result.cancelled) {
      awaitingRef.current = false;
      setAwaitingInput(false);
      setOutput("⏹ Stopped.");
      return;
    }
    if (result.needInput) {
      awaitingRef.current = true;
      setAwaitingInput(true);
      setOutputIsError(false);
      setOutput(result.stdout + (result.stderr ? `\n${result.stderr}` : ""));
      setTimeout(() => consoleInputRef.current && consoleInputRef.current.focus(), 30);
      return;
    }
    awaitingRef.current = false;
    setAwaitingInput(false);
    setOutputIsError(!result.success);
    setOutput(`${formatResult(result, { language: "python" })}\n\n⏱️ ${result.ms}ms`);
  };

  const submitConsoleInput = async () => {
    if (!awaitingRef.current) return;
    const value = consoleInput;
    setConsoleInput("");
    awaitingRef.current = false;
    setAwaitingInput(false);
    typedInputsRef.current = [...typedInputsRef.current, value];
    setOutput((prev) => prev + value + "\n");
    try {
      await runPythonStep();
    } finally {
      if (!awaitingRef.current) setIsRunning(false);
    }
  };

  const runCode = async () => {
    let keepRunning = false;
    if (!currentCode.trim()) {
      setOutput("❌ No code to execute. Please write some code first.");
      setOutputIsError(true);
      return;
    }

    setIsRunning(true);
    setOutputIsError(false);
    setOutput("🚀 Running...\n");
    awaitingRef.current = false;
    setAwaitingInput(false);
    setConsoleInput("");
    typedInputsRef.current = [];

    try {
      let result;
      switch (activeLanguage) {
        case "html":
          setShowPreview(true);
          setOutput("");
          return;
        case "css":
          if (!codes.html.trim()) {
            setShowPreview(false);
            setOutput("🎨 CSS styles HTML. Write some HTML in the HTML tab first, then press Run to see the preview.");
            return;
          }
          setShowPreview(true);
          setOutput("");
          return;
        case "javascript":
          if (usesPageApis(currentCode)) {
            if (codes.html.trim()) {
              // DOM code needs a page: run it inside the preview with the HTML + CSS
              setShowPreview(true);
              setOutput("");
              return;
            }
            setShowPreview(false);
            setOutputIsError(true);
            setOutput("This code uses the web page (document / window). Add some HTML in the HTML tab and press Run again - your JavaScript will run inside the Live Preview.");
            return;
          }
          setShowPreview(false);
          result = await runJavaScript(currentCode, stdin);
          break;
        case "python":
          setShowPreview(false);
          await runPythonStep();
          keepRunning = awaitingRef.current;
          return;
        case "java":
        case "cpp":
          setShowPreview(false);
          setOutput("⏳ Compiling and running on the server…\n");
          result = await runRemote({
            language: activeLanguage,
            code: currentCode,
            stdin,
            backendUrl: backend_url,
          });
          break;
        default:
          result = { success: true, stdout: "", ms: 0 };
      }

      if (result.cancelled) {
        setOutput("⏹ Stopped.");
        return;
      }
      setOutputIsError(!result.success);
      setOutput(
        `${formatResult(result, { language: activeLanguage })}\n\n⏱️ ${result.ms}ms`
      );
    } finally {
      if (!keepRunning) setIsRunning(false);
    }
  };

  const stopCode = () => {
    cancelAll();
    if (awaitingRef.current) {
      awaitingRef.current = false;
      setAwaitingInput(false);
      setIsRunning(false);
      setOutput((prev) => prev + "\n⏹ Stopped.");
    }
  };

  // Format code based on language
  const formatCode = () => {
    if (!currentCode.trim()) {
      toast.warning("No code to format!");
      return;
    }

    let formattedCode = currentCode;

    try {
      switch (activeLanguage) {
        case "javascript":
          formattedCode = formatJavaScript(currentCode);
          break;

        case "html":
          formattedCode = formatHTML(currentCode);
          break;

        case "css":
          formattedCode = formatCSS(currentCode);
          break;

        case "python":
          formattedCode = formatPython(currentCode);
          break;

        case "cpp":
        case "java":
          formattedCode = formatCLikeLanguage(currentCode);
          break;
      }

      setCodes((prev) => ({
        ...prev,
        [activeLanguage]: formattedCode,
      }));

      toast.success("Code formatted successfully!");
    } catch (error) {
      toast.error("Failed to format code");
      console.error("Format error:", error);
    }
  };

  // JavaScript formatter
  const formatJavaScript = (code) => {
    let formatted = code;
    let indentLevel = 0;
    const indentSize = 2;

    // Remove extra whitespace
    formatted = formatted.replace(/\s+/g, " ").trim();

    // Add spaces around operators
    formatted = formatted.replace(/([=+\-*/%<>!&|])=/g, " $1= ");
    formatted = formatted.replace(/([^=!<>])([=]{2,3})([^=])/g, "$1 $2 $3");
    formatted = formatted.replace(/([+\-*/%])/g, " $1 ");

    // Format function declarations and arrows
    formatted = formatted.replace(/\s*=>\s*/g, " => ");
    formatted = formatted.replace(/const\s+/g, "const ");
    formatted = formatted.replace(/let\s+/g, "let ");
    formatted = formatted.replace(/var\s+/g, "var ");
    formatted = formatted.replace(/function\s+/g, "function ");

    // Add newlines and proper spacing
    formatted = formatted.replace(/\s*{\s*/g, " {\n");
    formatted = formatted.replace(/\s*}\s*/g, "\n}\n");
    formatted = formatted.replace(/;\s*/g, ";\n");
    formatted = formatted.replace(/,\s*/g, ", ");

    // Format if/else
    formatted = formatted.replace(/\s*\}\s*else\s*\{/g, "\n} else {");
    formatted = formatted.replace(/if\s*\(/g, "if (");
    formatted = formatted.replace(/\)\s*{/g, ") {");

    // Split into lines and add proper indentation
    const lines = formatted.split("\n").filter((line) => line.trim());
    const result = [];

    lines.forEach((line) => {
      const trimmed = line.trim();

      // Decrease indent for closing braces
      if (trimmed.startsWith("}")) {
        indentLevel = Math.max(0, indentLevel - 1);
      }

      // Add indentation
      if (trimmed) {
        result.push(" ".repeat(indentLevel * indentSize) + trimmed);
      }

      // Increase indent after opening braces
      if (trimmed.endsWith("{")) {
        indentLevel++;
      }

      // Handle else blocks
      if (trimmed.includes("} else {")) {
        indentLevel = Math.max(0, indentLevel - 1);
        result[result.length - 1] =
          " ".repeat(indentLevel * indentSize) + trimmed;
        indentLevel++;
      }
    });

    return result.join("\n");
  };

  // CSS formatter
  const formatCSS = (code) => {
    let formatted = code.replace(/\s+/g, " ").trim();

    // Format selectors and rules
    formatted = formatted.replace(/\s*{\s*/g, " {\n  ");
    formatted = formatted.replace(/\s*}\s*/g, "\n}\n\n");
    formatted = formatted.replace(/;\s*/g, ";\n  ");
    formatted = formatted.replace(/,\s*/g, ",\n");

    // Clean up extra newlines
    formatted = formatted.replace(/\n{3,}/g, "\n\n");
    formatted = formatted.replace(/\n\s*\n\s*}/g, "\n}");

    return formatted.trim();
  };

  // HTML formatter
  const formatHTML = (code) => {
    let indent = 0;
    const indentSize = 2;

    // Remove extra whitespace between tags
    let formatted = code.replace(/>\s+</g, "><").trim();

    // Split by tags
    const tags = formatted.split(/(?=<)/);
    const result = [];

    tags.forEach((tag) => {
      const trimmed = tag.trim();
      if (!trimmed) return;

      // Decrease indent for closing tags
      if (trimmed.match(/^<\/\w/)) {
        indent = Math.max(0, indent - 1);
      }

      // Add indentation
      result.push(" ".repeat(indent * indentSize) + trimmed);

      // Increase indent for opening tags (but not self-closing)
      if (trimmed.match(/^<\w[^>]*[^\/]>$/)) {
        indent++;
      }
    });

    return result.join("\n");
  };

  // Python formatter
  const formatPython = (code) => {
    const lines = code.split("\n");
    const result = [];

    lines.forEach((line) => {
      const trimmed = line.trim();
      if (trimmed) {
        // Preserve Python's significant whitespace
        result.push(trimmed);
      }
    });

    return result.join("\n");
  };

  // C-like language formatter (C++, Java)
  const formatCLikeLanguage = (code) => {
    let formatted = code.replace(/\s+/g, " ").trim();
    let indentLevel = 0;
    const indentSize = 2;

    // Add spaces around operators
    formatted = formatted.replace(/([=+\-*/%<>!&|])=/g, " $1= ");

    // Format braces and statements
    formatted = formatted.replace(/\s*{\s*/g, " {\n");
    formatted = formatted.replace(/\s*}\s*/g, "\n}\n");
    formatted = formatted.replace(/;\s*/g, ";\n");

    // Format if/else, for, while
    formatted = formatted.replace(/\s*\}\s*else\s*\{/g, "\n} else {");
    formatted = formatted.replace(/(if|for|while)\s*\(/g, "$1 (");

    // Split into lines and add indentation
    const lines = formatted.split("\n").filter((line) => line.trim());
    const result = [];

    lines.forEach((line) => {
      const trimmed = line.trim();

      if (trimmed.startsWith("}")) {
        indentLevel = Math.max(0, indentLevel - 1);
      }

      if (trimmed) {
        result.push(" ".repeat(indentLevel * indentSize) + trimmed);
      }

      if (trimmed.endsWith("{")) {
        indentLevel++;
      }

      if (trimmed.includes("} else {")) {
        indentLevel = Math.max(0, indentLevel - 1);
        result[result.length - 1] =
          " ".repeat(indentLevel * indentSize) + trimmed;
        indentLevel++;
      }
    });

    return result.join("\n");
  };
  const handleKeyDown = (e) => {
    if (e.nativeEvent && e.nativeEvent.isComposing) return;

    // Format code on Ctrl+F
    if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key === "f") {
      e.preventDefault();
      formatCode();
      return;
    }

    const el = textareaRef.current;
    if (!el) return;

    // keyboard control of the suggestion list (like VS Code)
    if (showSuggestions && suggestions.length > 0) {
      if (e.key === "ArrowDown" && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        setSuggestIndex((i) => (i + 1) % suggestions.length);
        return;
      }
      if (e.key === "ArrowUp" && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        setSuggestIndex((i) => (i - 1 + suggestions.length) % suggestions.length);
        return;
      }
      if ((e.key === "Enter" || e.key === "Tab") && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
        e.preventDefault();
        handleSuggestionClick(suggestions[suggestIndex] || suggestions[0]);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        hideSuggestions();
        return;
      }
    }

    // Ctrl+Space: open suggestions on demand
    if ((e.ctrlKey || e.metaKey) && e.code === "Space") {
      e.preventDefault();
      refreshSuggestions(el.value, el.selectionStart, true);
      return;
    }

    if (e.key === "Escape") {
      hideSuggestions();
      return;
    }
    if (["ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown"].includes(e.key)) {
      hideSuggestions();
    }

    // typing helpers: auto-close brackets/quotes, smart Enter, Tab, Ctrl+Shift+Down (duplicate line) ...
    const state = { value: el.value, start: el.selectionStart, end: el.selectionEnd };
    const result = handleEditorKey(
      e.key,
      { ctrl: e.ctrlKey, shift: e.shiftKey, alt: e.altKey, meta: e.metaKey },
      state,
      activeLanguage
    );
    if (result) {
      e.preventDefault();
      applyEdit(result, state);
      // brackets / quotes / Enter / Backspace: let the follow-up onChange decide about suggestions
      if (e.key.length !== 1) hideSuggestions();
    }
  };

  // Copy code to clipboard
  const copyCode = async () => {
    if (!currentCode.trim()) {
      alert("No code to copy!");
      return;
    }
    try {
      await navigator.clipboard.writeText(currentCode);
      alert("Code copied to clipboard! 📋");
    } catch (err) {
      console.error("Failed to copy: ", err);
      // Fallback for older browsers
      const textArea = document.createElement("textarea");
      textArea.value = currentCode;
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand("copy");
      document.body.removeChild(textArea);
      alert("Code copied to clipboard! 📋");
    }
  };

  // Download code as file
  const downloadCode = () => {
    if (!currentCode.trim()) {
      alert("No code to download!");
      return;
    }

    const extensions = {
      javascript: "js",
      python: "py",
      html: "html",
      css: "css",
      cpp: "cpp",
      java: "java",
    };

    const blob = new Blob([currentCode], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `code.${extensions[activeLanguage]}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Toggle theme
  const toggleTheme = () => {
    setTheme(theme === "dark" ? "light" : "dark");
  };

  // Toggle output panel
  const toggleOutput = () => {
    setShowOutput(!showOutput);
  };

  // Toggle output maximize
  const toggleOutputMaximize = () => {
    setIsOutputMaximized(!isOutputMaximized);
  };

  // Open preview in new window
  const openPreviewInNewWindow = () => {
    const htmlContent = renderHTMLCSS();
    if (!htmlContent.trim()) {
      alert("No HTML/CSS content to preview!");
      return;
    }
    const newWindow = window.open("", "_blank");
    if (newWindow) {
      newWindow.document.write(htmlContent);
      newWindow.document.close();
    }
  };

  return (
    <div
      className={`flex flex-col min-h-0 overflow-hidden ${theme === "dark" ? "bg-gray-900 text-white" : "bg-gray-50 text-gray-900"} transition-colors duration-300`}
      style={{ height: "calc(100dvh - var(--nav-h, 0px))" }}
    >
      {/* Header */}
      <div
        className={`${theme === "dark" ? "bg-gray-800" : "bg-white"} border-b ${theme === "dark" ? "border-gray-700" : "border-gray-200"} p-2 sm:p-4 flex-shrink-0`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center space-x-2 sm:space-x-4">
            <div className="p-2 bg-gradient-to-r from-blue-500 to-purple-600 rounded-lg">
              <Code className="w-6 h-6 text-white" />
            </div>
            <h1 className="text-lg sm:text-2xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">
              CodeWave Editor
            </h1>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 w-full sm:w-auto overflow-x-auto sm:overflow-visible pb-0.5 [scrollbar-width:none] [&>button]:shrink-0">
            {(activeLanguage === "html" || activeLanguage === "css") && (
              <button
                onClick={openPreviewInNewWindow}
                className="flex items-center space-x-2 px-3 py-2 bg-gradient-to-r from-indigo-500 to-indigo-600 hover:from-indigo-600 hover:to-indigo-700 cursor-pointer text-white rounded-lg transition-colors shadow-lg"
                title="Open Preview in New Window"
              >
                <ExternalLink className="w-4 h-4" />
                <span className="hidden md:inline">Preview</span>
              </button>
            )}
            <button
              onClick={handleOpenModal}
              className="flex items-center space-x-2 bg-blue-600 hover:bg-blue-700 cursor-pointer px-3 sm:px-4 py-2 rounded-lg transition-colors"
            >
              <FolderOpen size={18} />
              <span className="hidden md:inline">Open Project</span>
            </button>

            <button
              onClick={toggleOutput}
              className={`p-2 rounded-lg transition-colors hover:cursor-pointer ${
                showOutput
                  ? "bg-blue-500 text-white"
                  : `${theme === "dark" ? "hover:bg-gray-700" : "hover:bg-gray-200"}`
              }`}
              title="Toggle Output Panel"
            >
              {showOutput ? (
                <EyeOff className="w-5 h-5" />
              ) : (
                <Eye className="w-5 h-5" />
              )}
            </button>

            <button
              onClick={toggleTheme}
              className={`p-2 rounded-lg ${theme === "dark" ? "hover:bg-gray-700" : "hover:bg-gray-200"} transition-colors hover:cursor-pointer`}
              title="Toggle Theme"
            >
              <Palette className="w-5 h-5" />
            </button>

            <button
              onClick={() => setIsSaveModalOpen(true)}
              disabled={isSaving}
              className="flex items-center space-x-2 px-3 sm:px-4 py-2 bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 cursor-pointer text-white rounded-lg transition-colors disabled:opacity-50 shadow-lg"
              title="Save Code"
            >
              <Save className="w-4 h-4" />
              <span className="hidden md:inline">{isSaving ? "Saving..." : "Save"}</span>
            </button>

            <button
              onClick={isRunning ? stopCode : runCode}
              className={`flex items-center space-x-2 px-3 sm:px-4 py-2 bg-gradient-to-r ${
                isRunning
                  ? "from-red-500 to-red-600 hover:from-red-600 hover:to-red-700"
                  : "from-green-500 to-green-600 hover:from-green-600 hover:to-green-700"
              } cursor-pointer text-white rounded-lg transition-colors shadow-lg`}
              title={isRunning ? "Stop" : "Run Code"}
            >
              {isRunning ? <Square className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              <span>{isRunning ? "Stop" : "Run"}</span>
            </button>
          </div>
        </div>

        {/* Language Tabs */}
        <div className="flex gap-1 mt-2 sm:mt-4 overflow-x-auto pb-1 [scrollbar-width:none]">
          {Object.entries(languages).map(([key, lang]) => (
            <button
              key={key}
              onClick={() => {
                setActiveLanguage(key);
                setShowSuggestions(false);
                if (key !== "html" && key !== "css") {
                  setShowPreview(false);
                }
              }}
              className={`flex shrink-0 items-center space-x-2 px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg hover:cursor-pointer whitespace-nowrap transition-all ${
                activeLanguage === key
                  ? `${lang.color} text-white shadow-lg`
                  : `${theme === "dark" ? "bg-gray-700 hover:bg-gray-600" : "bg-gray-200 hover:bg-gray-300"}`
              }`}
            >
              <div
                className={`w-3 h-3 rounded-full ${activeLanguage === key ? "bg-white" : lang.color}`}
              ></div>
              <span className="font-medium">{lang.name}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Code Editor Panel */}
        <div
          className={`${showOutput && isOutputMaximized ? "hidden" : "flex"} flex-1 min-h-0 min-w-0 flex-col ${showOutput ? "lg:w-1/2" : ""} transition-all duration-300`}
        >
          <div
            className={`${theme === "dark" ? "bg-gray-800" : "bg-white"} border-b ${theme === "dark" ? "border-gray-700" : "border-gray-200"} px-3 sm:px-4 py-1.5 sm:py-2 flex items-center justify-between`}
          >
            <div className="flex items-center space-x-2">
              <Terminal className="w-4 h-4" />
              <span className="font-medium">
                {languages[activeLanguage].name}<span className="hidden sm:inline"> Editor</span>
              </span>
            </div>
            <div className="flex items-center space-x-2">
              <button
                onClick={copyCode}
                className={`p-2 rounded ${theme === "dark" ? "hover:bg-gray-700" : "hover:bg-gray-200"} hover:cursor-pointer transition-colors`}
                title="Copy Code"
              >
                <Copy className="w-4 h-4" />
              </button>

              <button
                onClick={formatCode}
                className={`p-2 rounded ${theme === "dark" ? "hover:bg-gray-700" : "hover:bg-gray-200"} hover:cursor-pointer transition-colors`}
                title="Format Code (Ctrl+F)"
              >
                <CodeSquare className="w-4 h-4" />
              </button>

              <button
                onClick={downloadCode}
                className={`p-2 rounded ${theme === "dark" ? "hover:bg-gray-700" : "hover:bg-gray-200"} hover:cursor-pointer transition-colors`}
                title="Download Code"
              >
                <Download className="w-4 h-4" />
              </button>
              <button
                onClick={clearCode}
                className={`p-2 rounded ${theme === "dark" ? "hover:bg-gray-700" : "hover:bg-gray-200"} hover:cursor-pointer transition-colors`}
                title="Clear Code"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 relative">
            <textarea
              ref={textareaRef}
              value={currentCode}
              onChange={handleInputChange}
              onKeyDown={handleKeyDown}
              onBlur={() => setTimeout(hideSuggestions, 200)}
              onClick={hideSuggestions}
              className={`w-full h-full p-3 sm:p-4 resize-none outline-none font-mono text-sm leading-relaxed ${
                theme === "dark"
                  ? "bg-gray-900 text-white"
                  : "bg-gray-50 text-gray-900"
              } transition-colors`}
              placeholder={`Write your ${languages[activeLanguage].name} code here...`}
              spellCheck="false"
              autoCapitalize="off"
              autoCorrect="off"
              autoComplete="off"
              wrap="soft"
              style={{
                tabSize: 4,
                fontFamily:
                  'Monaco, "Cascadia Code", "Roboto Mono", Consolas, "Courier New", monospace',
              }}
            />

            {/* Autocomplete Suggestions */}
            {showSuggestions && suggestions.length > 0 && (
              <div
                className={`absolute z-50 w-[280px] max-w-[90%] overflow-hidden ${theme === "dark" ? "bg-gray-800" : "bg-white"} border ${
                  theme === "dark" ? "border-gray-600" : "border-gray-300"
                } rounded-md shadow-2xl`}
                style={{
                  top: suggestionPosition.top,
                  left: suggestionPosition.left,
                }}
                onMouseDown={(e) => e.preventDefault()}
              >
                <div className="py-1 max-h-60 overflow-y-auto">
                  {suggestions.map((item, index) => (
                    <button
                      key={item.kind + item.label}
                      type="button"
                      ref={(node) => {
                        if (node && index === suggestIndex) node.scrollIntoView({ block: "nearest" });
                      }}
                      onMouseEnter={() => setSuggestIndex(index)}
                      onClick={() => handleSuggestionClick(item)}
                      className={`w-full flex items-center gap-2 text-left px-2 py-1 text-sm transition-colors ${
                        index === suggestIndex
                          ? theme === "dark"
                            ? "bg-blue-600 text-white"
                            : "bg-blue-100 text-gray-900"
                          : theme === "dark"
                            ? "hover:bg-gray-700"
                            : "hover:bg-gray-100"
                      }`}
                    >
                      <span className="w-5 shrink-0 text-center text-[10px] font-bold opacity-70">
                        {{ snippet: "{}", keyword: "K", builtin: "ƒ", member: "•", word: "ab", tag: "<>", property: "P", value: "V", function: "ƒ" }[item.kind] || "•"}
                      </span>
                      <span className="font-mono font-medium truncate">{item.label}</span>
                      {item.kind === "snippet" && (
                        <span className="ml-auto text-xs opacity-60">snippet</span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Phone-only symbol bar: the keys that are hard to reach on a phone keyboard */}
          <div
            className={`lg:hidden shrink-0 flex gap-1 overflow-x-auto px-2 py-1.5 border-t [scrollbar-width:none] ${theme === "dark" ? "bg-gray-800 border-gray-700" : "bg-white border-gray-200"}`}
            aria-label="Code symbols"
          >
            {["Tab", "{", "}", "(", ")", "[", "]", "<", ">", "=", ";", ":", '"', "'", "/", "\\", "+", "-", "*", "#", "&", "|", "!", "_", "$"].map((k) => (
              <button
                key={k}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onTouchStart={(e) => e.preventDefault()}
                onClick={() => insertText(k === "Tab" ? "  " : k)}
                className={`shrink-0 min-w-[2.5rem] h-9 px-2 rounded-lg font-mono text-sm ${theme === "dark" ? "bg-gray-700 active:bg-gray-600" : "bg-gray-200 active:bg-gray-300"}`}
              >
                {k}
              </button>
            ))}
          </div>
        </div>

        {/* Output/Preview Panel */}
        {showOutput && (
          <div
            className={`${isOutputMaximized ? "flex-1" : "h-[42%] shrink-0 lg:h-auto lg:shrink lg:w-1/2"} min-h-0 min-w-0 flex flex-col border-t lg:border-t-0 lg:border-l ${theme === "dark" ? "border-gray-700" : "border-gray-200"} transition-all duration-300`}
          >
            <div
              className={`${theme === "dark" ? "bg-gray-800" : "bg-white"} border-b ${theme === "dark" ? "border-gray-700" : "border-gray-200"} px-3 sm:px-4 py-1.5 sm:py-2 flex items-center justify-between`}
            >
              <div className="flex items-center space-x-2">
                <Terminal className="w-4 h-4" />
                <span className="font-medium">
                  {showPreview && PREVIEW_LANGS.includes(activeLanguage)
                    ? "Live Preview"
                    : "Output Console"}
                </span>
              </div>
              <div className="flex items-center space-x-2">
                <button
                  onClick={toggleOutputMaximize}
                  className={`p-2 rounded ${theme === "dark" ? "hover:bg-gray-700" : "hover:bg-gray-200"} hover:cursor-pointer transition-colors`}
                  title={
                    isOutputMaximized ? "Minimize Output" : "Maximize Output"
                  }
                >
                  {isOutputMaximized ? (
                    <Minimize2 className="w-4 h-4" />
                  ) : (
                    <Maximize2 className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-hidden">
              {showPreview && PREVIEW_LANGS.includes(activeLanguage) ? (
                <div className="h-full">
                  <iframe
                    ref={previewRef}
                    srcDoc={renderHTMLCSS()}
                    className="w-full h-full border-0"
                    title="HTML/CSS Preview"
                    sandbox="allow-scripts allow-modals allow-forms"
                  />
                </div>
              ) : (
                <div className="h-full flex flex-col">
                  <pre
                    className={`flex-1 min-h-0 w-full p-3 sm:p-4 overflow-auto font-mono text-sm ${
                      theme === "dark"
                        ? outputIsError
                          ? "bg-gray-900 text-red-400"
                          : "bg-gray-900 text-green-400"
                        : outputIsError
                          ? "bg-gray-50 text-red-600"
                          : "bg-gray-50 text-gray-800"
                    } transition-colors whitespace-pre-wrap`}
                  >
                    {output ||
                      "Output will appear here when you run your code..."}
                  </pre>
                  {awaitingInput && activeLanguage === "python" && (
                    <div
                      className={`shrink-0 flex items-center gap-2 px-3 py-2 border-t ${
                        theme === "dark" ? "border-gray-700 bg-gray-800" : "border-gray-200 bg-white"
                      }`}
                    >
                      <span className="text-xs font-semibold text-yellow-500 whitespace-nowrap">input ▸</span>
                      <input
                        ref={consoleInputRef}
                        value={consoleInput}
                        onChange={(e) => setConsoleInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            submitConsoleInput();
                          }
                        }}
                        placeholder="Type your answer and press Enter"
                        autoComplete="off"
                        spellCheck="false"
                        className="flex-1 min-w-0 px-2 py-1 rounded font-mono text-sm bg-transparent outline-none border border-yellow-500/60 focus:border-yellow-400"
                      />
                      <button
                        type="button"
                        onClick={submitConsoleInput}
                        className="px-3 py-1 rounded text-sm bg-yellow-500 text-black hover:bg-yellow-400"
                      >
                        Enter
                      </button>
                    </div>
                  )}
                  {STDIN_LANGS.includes(activeLanguage) && (
                    <div
                      className={`border-t ${
                        theme === "dark"
                          ? "border-gray-700 bg-gray-800"
                          : "border-gray-200 bg-white"
                      }`}
                    >
                      <label className="block px-4 pt-2 text-xs uppercase tracking-wide opacity-70">
                        {activeLanguage === "python"
                          ? "Optional pre-filled input - one value per line (if empty, input() asks you in the console)"
                          : "Input (stdin) - one value per line, read by "}{" "}
                        {activeLanguage === "python"
                          ? ""
                          : activeLanguage === "java"
                            ? "Scanner"
                            : activeLanguage === "cpp"
                              ? "cin"
                              : "prompt()"}
                      </label>
                      <textarea
                        value={stdin}
                        onChange={(e) => setStdin(e.target.value)}
                        rows={3}
                        placeholder={"e.g.\n5\n10"}
                        className="w-full px-4 py-2 font-mono text-sm bg-transparent outline-none resize-none"
                      />
                      {activeLanguage === "java" && (
                        <p className="px-4 pb-2 text-xs opacity-60">
                          Java: the public class must be named <code>Main</code>.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      <CodeProjectsModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSelectProject={handleSelectProject}
        userId={userData.userId}
      />

      {/* Save File Name Modal */}
      {isSaveModalOpen && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-3 sm:p-4">
          <div className="bg-gray-800 rounded-lg shadow-2xl w-full max-w-md p-4 sm:p-6 max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold text-white flex items-center space-x-2">
                <Save className="w-5 h-5" />
                <span>Save Code File</span>
              </h2>
              <button
                onClick={() => setIsSaveModalOpen(false)}
                className="p-1 hover:bg-gray-700 rounded transition-colors"
                disabled={isSaving}
              >
                <X className="w-5 h-5 text-gray-400" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">
                  File Name
                </label>
                <div className="flex items-center space-x-2">
                  <input
                    type="text"
                    value={fileName}
                    onChange={(e) => setFileName(e.target.value)}
                    onKeyPress={(e) => {
                      if (e.key === "Enter" && fileName.trim()) {
                        saveCodeToBackend();
                      }
                    }}
                    placeholder="Enter file name..."
                    className="flex-1 px-4 py-2 bg-gray-700 text-white rounded-lg outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                    autoFocus
                    disabled={isSaving}
                  />
                  <span className="text-gray-400 font-mono">
                    .{getFileExtension(activeLanguage)}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-end space-x-3 pt-4 border-t border-gray-700">
                <button
                  onClick={() => setIsSaveModalOpen(false)}
                  className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg transition-colors"
                  disabled={isSaving}
                >
                  Cancel
                </button>
                <button
                  onClick={saveCodeToBackend}
                  disabled={!fileName.trim() || isSaving}
                  className="flex items-center space-x-2 px-4 py-2 bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 text-white rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Save className="w-4 h-4" />
                  <span>{isSaving ? "Saving..." : "Save"}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CodeEditor;
