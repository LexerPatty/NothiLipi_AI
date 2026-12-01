import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  Terminal,
  Globe,
  Network,
  MapPin,
  Clock,
  ShieldCheck,
  RefreshCw,
  Copy,
  Check,
  Wifi,
  Server,
  Activity,
  Radio,
  ExternalLink,
  Navigation,
  Signal,
  Fingerprint,
  Map,
  CircleAlert,
  Zap,
  ChevronRight,
  Home,
} from "lucide-react";

// ==================================================
// API CONFIGURATION
// ==================================================

const TIMEOUT = 8000;

const IPV4_URL = "https://api.ipify.org?format=json";
const IPV6_URL = "https://api6.ipify.org?format=json";
const GEO_URL = "https://ipwho.is/";

// ==================================================
// API FETCH FUNCTION
// ==================================================

async function fetchJSON(url) {
  const controller = new AbortController();

  const timeout = setTimeout(() => {
    controller.abort();
  }, TIMEOUT);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
      },
    });

    if (!response.ok) {
      throw new Error(`Request failed: ${response.status}`);
    }

    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

// ==================================================
// GET PUBLIC IP
// ==================================================

async function getPublicIP(url) {
  try {
    const data = await fetchJSON(url);
    return data?.ip || null;
  } catch {
    return null;
  }
}

// ==================================================
// GET IP DETAILS
// ==================================================

async function getIPDetails(ip) {
  if (!ip) return null;

  try {
    const data = await fetchJSON(
      `${GEO_URL}${encodeURIComponent(ip)}`
    );

    if (!data || data.success !== true) {
      return {
        ip,
        error: data?.message || "Unable to fetch IP details",
      };
    }

    const connection = data.connection || {};
    const timezone = data.timezone || {};

    return {
      ip,
      city: data.city || null,
      state_region: data.region || null,
      country: data.country || null,
      postal_code: data.postal || null,
      time_zone: timezone.utc || null,
      time_zone_id: timezone.id || null,
      isp: connection.isp || null,
      asn: connection.asn || null,
      latitude: data.latitude ?? null,
      longitude: data.longitude ?? null,
    };
  } catch {
    return {
      ip,
      error: "Unable to fetch location information",
    };
  }
}

// ==================================================
// GET COMPLETE IP INFORMATION
// ==================================================

async function getIPInfo() {
  const [ipv4, ipv6] = await Promise.all([
    getPublicIP(IPV4_URL),
    getPublicIP(IPV6_URL),
  ]);

  const [ipv4_details, ipv6_details] = await Promise.all([
    getIPDetails(ipv4),
    getIPDetails(ipv6),
  ]);

  return {
    ipv4,
    ipv6,
    ipv4_details,
    ipv6_details,
  };
}

// ==================================================
// REUSABLE COMPONENTS
// ==================================================

function CopyButton({ value, copied, onClick }) {
  return (
    <button
      onClick={onClick}
      disabled={!value}
      className="inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs font-bold text-cyan-300 transition hover:border-cyan-400 hover:bg-cyan-500/20 disabled:cursor-not-allowed disabled:opacity-40"
    >
      {copied ? <Check size={15} /> : <Copy size={15} />}
      <span>{copied ? "Copied" : "Copy"}</span>
    </button>
  );
}

function StatusBadge({ active, children }) {
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider ${
        active
          ? "border-emerald-400/20 bg-emerald-400/10 text-emerald-400"
          : "border-slate-600 bg-slate-800 text-slate-400"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          active ? "animate-pulse bg-emerald-400" : "bg-slate-500"
        }`}
      />
      {children}
    </span>
  );
}

function DetailRow({ label, value, icon: Icon, onCopy }) {
  return (
    <div className="group flex min-h-[47px] items-center justify-between gap-3 border-b border-slate-700/50 px-3 py-2.5 transition hover:bg-cyan-400/[0.04] last:border-0">

      <div className="flex min-w-0 items-center gap-3">

        <Icon
          size={15}
          className="shrink-0 text-slate-500 transition group-hover:text-cyan-400"
        />

        <span className="shrink-0 text-xs font-semibold text-slate-400">
          {label}:
        </span>

        <span className="truncate text-xs font-medium text-slate-200 sm:text-sm">
          {value || "Not available"}
        </span>

      </div>

      {value && (
        <button
          onClick={() => onCopy(value, label)}
          title={`Copy ${label}`}
          className="shrink-0 rounded-md p-1.5 text-slate-600 opacity-0 transition hover:bg-cyan-400/10 hover:text-cyan-400 group-hover:opacity-100"
        >
          <Copy size={14} />
        </button>
      )}

    </div>
  );
}

// ==================================================
// IP ADDRESS CARD
// ==================================================

function IPAddressCard({
  version,
  address,
  copied,
  onCopy,
}) {
  const isIPv4 = version === "IPv4";

  return (
    <div
      className={`flex flex-col gap-3 rounded-xl border p-4 transition sm:flex-row sm:items-center sm:justify-between ${
        isIPv4
          ? "border-cyan-500/30 bg-cyan-500/[0.05]"
          : "border-emerald-500/30 bg-emerald-500/[0.05]"
      }`}
    >

      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">

        <div className="flex items-center gap-2">
          <div
            className={`rounded-lg p-2 ${
              isIPv4
                ? "bg-cyan-500/10 text-cyan-400"
                : "bg-emerald-500/10 text-emerald-400"
            }`}
          >
            {isIPv4 ? <Globe size={17} /> : <Network size={17} />}
          </div>

          <span className="whitespace-nowrap text-xs font-semibold text-slate-400">
            Your IP Address ({version})
          </span>
        </div>

        <span
          className={`break-all font-mono text-lg font-bold tracking-wide sm:text-xl ${
            isIPv4 ? "text-cyan-300" : "text-emerald-300"
          }`}
        >
          {address || "Not detected"}
        </span>

      </div>

      <div className="flex items-center gap-2">

        <StatusBadge active={Boolean(address)}>
          {address ? "Available" : "Unavailable"}
        </StatusBadge>

        <CopyButton
          value={address}
          copied={copied}
          onClick={() => onCopy(address, version)}
        />

      </div>

    </div>
  );
}

// ==================================================
// IP DETAILS PANEL
// ==================================================

function IPDetailsPanel({
  details,
  onCopy,
  onTabChange,
  activeTab,
  ipv4,
  ipv6,
}) {
  const fields = [
    {
      label: "City",
      value: details?.city,
      icon: MapPin,
    },
    {
      label: "State / Region",
      value: details?.state_region,
      icon: Navigation,
    },
    {
      label: "Country",
      value: details?.country,
      icon: Globe,
    },
    {
      label: "Postal Code",
      value: details?.postal_code,
      icon: Map,
    },
    {
      label: "Time Zone",
      value: details?.time_zone,
      icon: Clock,
    },
    {
      label: "Timezone ID",
      value: details?.time_zone_id,
      icon: Clock,
    },
    {
      label: "ISP",
      value: details?.isp,
      icon: Wifi,
    },
    {
      label: "ASN",
      value: details?.asn,
      icon: Fingerprint,
    },
    {
      label: "Latitude",
      value: details?.latitude,
      icon: Navigation,
    },
    {
      label: "Longitude",
      value: details?.longitude,
      icon: Navigation,
    },
  ];

  return (
    <div className="overflow-hidden rounded-2xl bg-white">

      {/* TABS */}

      <div className="grid grid-cols-2 border-b border-slate-700/70">

        <button
          onClick={() => onTabChange("ipv4")}
          className={`flex cursor-pointer items-center justify-center gap-2 px-3 py-4 text-xs font-bold transition sm:text-sm ${
            activeTab === "ipv4"
              ? "border-b-2 border-cyan-400 bg-cyan-400/10 text-cyan-300"
              : "text-slate-400 hover:bg-white/[0.03] hover:text-white"
          }`}
        >
          <Globe size={16} />
          IPv4 Details
        </button>

        <button
          onClick={() => onTabChange("ipv6")}
          className={`flex cursor-pointer items-center justify-center gap-2 px-3 py-4 text-xs font-bold transition sm:text-sm ${
            activeTab === "ipv6"
              ? "border-b-2 border-emerald-400 bg-emerald-400/10 text-emerald-300"
              : "text-slate-400 hover:bg-white/[0.03] hover:text-white"
          }`}
        >
          <Network size={16} />
          IPv6 Details
        </button>

      </div>

      {/* DETAILS */}

      <div className="p-3 sm:p-4">

        <div className="mb-4 flex items-center justify-between gap-2 rounded-lg border border-amber-400/20 bg-white px-3 py-3">

          <div className="flex items-center gap-2 text-amber-300">
            <CircleAlert size={16} />

            <span className="text-[10px] font-bold uppercase tracking-wider sm:text-xs">
              Visible from your IP address
            </span>
          </div>

          <span className="text-[9px] font-semibold text-amber-400/70">
            APPROXIMATE
          </span>

        </div>

        <div className="mb-3 flex items-center justify-between">

          <span className="text-xs font-semibold text-slate-400">
            Network Information
          </span>

          <span className="font-mono text-[10px] text-slate-500">
            {activeTab === "ipv4" ? "IPv4" : "IPv6"}
          </span>

        </div>

        {details?.error ? (
          <div className="rounded-xl border border-red-500/20 bg-white p-4 text-xs">
            {details.error}
          </div>
        ) : details ? (
          <div className="overflow-hidden rounded-xl bg-white">

            {fields.map((field) => (
              <DetailRow
                key={field.label}
                label={field.label}
                value={field.value}
                icon={field.icon}
                onCopy={onCopy}
              />
            ))}

          </div>
        ) : (
          <div className="rounded-xl border border-slate-700/50 bg-[#0b1422] p-8 text-center">

            <WifiOff
              size={25}
              className="mx-auto text-slate-500"
            />

            <p className="mt-3 text-sm font-semibold text-slate-300">
              No IP details available
            </p>

            <p className="mt-1 text-xs text-slate-500">
              {activeTab === "ipv4" && !ipv4
                ? "IPv4 is not supported or unavailable on this network."
                : !ipv6
                  ? "IPv6 is not available on this network."
                  : "Location information could not be retrieved."}
            </p>

          </div>
        )}

      </div>

    </div>
  );
}

// ==================================================
// LOCATION MAP
// ==================================================

function LocationMap({ details }) {
  const latitude = details?.latitude;
  const longitude = details?.longitude;

  const validCoordinates =
    typeof latitude === "number" &&
    typeof longitude === "number" &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180;

  const mapUrl = validCoordinates
    ? `https://www.openstreetmap.org/export/embed.html?bbox=${longitude - 0.08}%2C${latitude - 0.06}%2C${longitude + 0.08}%2C${latitude + 0.06}&layer=mapnik&marker=${latitude}%2C${longitude}`
    : null;

  const googleMapsUrl = validCoordinates
    ? `https://www.google.com/maps?q=${latitude},${longitude}`
    : null;

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-700/70 bg-[#101b2b]">

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-700/60 p-4">

        <div>
          <div className="flex items-center gap-2">
            <MapPin size={17} className="text-emerald-400" />

            <h3 className="text-sm font-bold text-white">
              Approximate IP Location
            </h3>
          </div>

          <p className="mt-1 text-[10px] text-slate-500">
            Based on public IP geolocation
          </p>
        </div>

        {googleMapsUrl && (
          <a
            href={googleMapsUrl}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 rounded-lg border border-cyan-500/20 bg-cyan-500/10 px-3 py-2 text-[10px] font-bold text-cyan-300 transition hover:bg-cyan-500/20"
          >
            Open in Maps
            <ExternalLink size={12} />
          </a>
        )}

      </div>

      {mapUrl ? (
        <iframe
          title="Approximate IP Location Map"
          src={mapUrl}
          loading="lazy"
          className="h-[280px] w-full border-0 sm:h-[350px]"
          referrerPolicy="no-referrer"
        />
      ) : (
        <div className="flex h-[280px] flex-col items-center justify-center bg-[#0b1422] text-center">

          <MapPin size={32} className="text-slate-600" />

          <p className="mt-3 text-sm font-semibold text-slate-300">
            Location unavailable
          </p>

          <p className="mt-1 px-5 text-xs text-slate-500">
            Coordinates will appear when geolocation data is available.
          </p>

        </div>
      )}

      <div className="border-t border-slate-700/60 p-4">

        <div className="grid grid-cols-2 gap-3">

          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-500">
              Latitude
            </p>

            <p className="mt-1 font-mono text-xs text-slate-200">
              {validCoordinates ? latitude : "N/A"}
            </p>
          </div>

          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-500">
              Longitude
            </p>

            <p className="mt-1 font-mono text-xs text-slate-200">
              {validCoordinates ? longitude : "N/A"}
            </p>
          </div>

        </div>

        <p className="mt-3 text-[10px] leading-5 text-slate-500">
          <CircleAlert size={11} className="mr-1 inline" />
          IP-based location is approximate and may not represent your exact
          physical location.
        </p>

      </div>

    </div>
  );
}

// ==================================================
// MAIN APPLICATION
// ==================================================

export default function App() {
    const navigate = useNavigate();
  const [ipData, setIpData] = useState(null);
  const [activeTab, setActiveTab] = useState("ipv4");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [copied, setCopied] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);
  const [executionCount, setExecutionCount] = useState(0);

  // ------------------------------------------------
  // COPY FUNCTION
  // ------------------------------------------------

  const handleCopy = async (value, key = "general") => {
    if (value === null || value === undefined || value === "") return;

    try {
      await navigator.clipboard.writeText(String(value));

      setCopied(key);

      setTimeout(() => {
        setCopied("");
      }, 1800);
    } catch {
      setError("Unable to copy. Check clipboard permissions.");
    }
  };

  // ------------------------------------------------
  // IP DETECTION
  // ------------------------------------------------

  const runIPChecker = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const result = await getIPInfo();

      if (!result.ipv4 && !result.ipv6) {
        throw new Error(
          "Unable to detect your public IP. Check your internet connection."
        );
      }

      setIpData(result);

      setActiveTab(
        result.ipv4 ? "ipv4" : "ipv6"
      );

      setLastUpdated(new Date());

      setExecutionCount((count) => count + 1);

    } catch (err) {
      setError(err.message || "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }, []);

  // ------------------------------------------------
  // INITIAL LOAD
  // ------------------------------------------------

  useEffect(() => {
    runIPChecker();
  }, [runIPChecker]);

  // ------------------------------------------------
  // CURRENT DETAILS
  // ------------------------------------------------

  const currentDetails =
    activeTab === "ipv4"
      ? ipData?.ipv4_details
      : ipData?.ipv6_details;

  const totalIPs = [
    ipData?.ipv4,
    ipData?.ipv6,
  ].filter(Boolean).length;

  const isConnected = Boolean(
    ipData?.ipv4 || ipData?.ipv6
  );

  // ------------------------------------------------
  // RENDER
  // ------------------------------------------------

  return (
    <main className="min-h-screen bg-[#f5f7ff] text-slate-800 px-4 py-6 sm:px-6 lg:px-10">

      <div className="mx-auto max-w-[1500px]">

        {/* ==========================================
            HEADER
        ========================================== */}

        <header className="mb-7 flex flex-wrap items-center justify-between gap-4">

          <div className="flex items-center gap-3">

            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-cyan-400/20 bg-cyan-400/10 text-cyan-400 shadow-lg shadow-cyan-500/10">
              <Terminal size={24} />
            </div>

            <div>

              <h1 className="text-xl font-extrabold tracking-tight text-red sm:text-2xl">
                IP<span className="text-cyan-400">Checker</span>
              </h1>

              <p className="mt-1 text-[9px] font-bold uppercase tracking-[0.22em] text-slate-500">
                Network Intelligence Terminal
              </p>

            </div>

          </div>

          <div className="flex items-center gap-3">

            <button
            onClick={() => navigate("/dashboard")}
            title="Go to Dashboard"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-blue-100 bg-blue-50 text-blue-600 transition hover:bg-blue-600 hover:text-white"
          >
            <Home size={18} />
          </button>

            <button
              onClick={runIPChecker}
              disabled={loading}
              className="flex cursor-pointer items-center gap-2 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-4 py-2.5 text-xs font-bold text-cyan-300 transition hover:bg-cyan-500/20 disabled:opacity-50"
            >
              <RefreshCw
                size={15}
                className={loading ? "animate-spin" : ""}
              />
            </button>

          </div>

        </header>

        {/* ==========================================
            MAIN TERMINAL
        ========================================== */}

        <section className="overflow-hidden rounded-2xl bg-blue-50 shadow-2xl shadow-black/30">

          {/* TERMINAL BAR */}


          {/* TERMINAL CONTENT */}

          <div className="p-4 sm:p-6 lg:p-7">

            {/* COMMAND EXECUTION */}


            {/* LOADING */}

            {loading && !ipData && (
              <div className="flex min-h-[300px] flex-col items-center justify-center">

                <div className="relative flex h-20 w-20 items-center justify-center">

                  <div className="absolute inset-0 animate-spin rounded-full border-2 border-cyan-500/20 border-t-cyan-400" />

                  <Globe size={30} className="text-cyan-400" />

                </div>

                <h3 className="mt-5 text-sm font-bold text-white">
                  Detecting your IP address...
                </h3>

                <p className="mt-2 text-xs text-slate-500">
                  Establishing connection and retrieving network details.
                </p>

              </div>
            )}

            {/* ERROR */}

            {!loading && error && !ipData && (
              <div className="rounded-xl border border-red-500/20 bg-red-500/5 p-6 text-center">

                <CircleAlert
                  size={30}
                  className="mx-auto text-red-400"
                />

                <p className="mt-3 text-sm font-bold text-red-400">
                  Network Detection Failed
                </p>

                <p className="mt-2 text-xs text-slate-400">
                  {error}
                </p>

                <button
                  onClick={runIPChecker}
                  className="mt-5 rounded-lg bg-red-500/10 px-4 py-2 text-xs font-bold text-red-400 hover:bg-red-500/20"
                >
                  Try Again
                </button>

              </div>
            )}

            {/* ==========================================
                IP DASHBOARD
            ========================================== */}

            {ipData && (

              <div className="space-y-5">

                {/* IP ADDRESS SECTION */}

                <div className="space-y-3">

                  <div className="mb-3 flex items-center justify-between">

                    <h2 className="flex items-center gap-2 text-sm font-bold text-white">
                      <Signal size={17} className="text-cyan-400" />
                      Your Public IP Addresses
                    </h2>

                    <span className="font-mono text-[10px] text-slate-500">
                      {totalIPs} ADDRESSES FOUND
                    </span>

                  </div>

                  <IPAddressCard
                    version="IPv4"
                    address={ipData.ipv4}
                    copied={copied === "IPv4"}
                    onCopy={handleCopy}
                  />

                  <IPAddressCard
                    version="IPv6"
                    address={ipData.ipv6}
                    copied={copied === "IPv6"}
                    onCopy={handleCopy}
                  />

                  {/* DUAL IP MESSAGE */}

                  <div className="flex items-start gap-2 rounded-lg border border-slate-700/50 bg-white/[0.025] p-3">

                    <CircleAlert
                      size={15}
                      className="mt-0.5 shrink-0 text-cyan-400"
                    />

                    <p className="text-xs leading-6 text-slate-400">

                      {ipData.ipv4 && ipData.ipv6 ? (
                        <>
                          You have two IP addresses, an IPv4 and an IPv6.
                          That's normal. Your network supports both protocols.
                        </>
                      ) : ipData.ipv4 ? (
                        <>
                          Your network currently has an IPv4 address.
                          IPv6 is not available or enabled.
                        </>
                      ) : (
                        <>
                          Your network currently has an IPv6 address.
                          IPv4 is not available through the detection service.
                        </>
                      )}

                    </p>

                  </div>

                </div>

                {/* MAIN DETAILS + MAP */}

                <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[1.08fr_0.92fr]">

                  {/* LEFT: IP DETAILS */}

                  <div className="min-w-0">

                    <div className="mb-4 flex items-center justify-between">

                      <div>
                        <h2 className="text-sm font-bold text-white">
                          Network Details
                        </h2>

                        <p className="mt-1 text-[10px] text-slate-500">
                          IP address and connection information
                        </p>
                      </div>

                      <StatusBadge
                        active={Boolean(currentDetails && !currentDetails.error)}
                      >
                        {currentDetails && !currentDetails.error
                          ? "Verified"
                          : "Unavailable"}
                      </StatusBadge>

                    </div>

                    <IPDetailsPanel
                      details={currentDetails}
                      activeTab={activeTab}
                      onTabChange={setActiveTab}
                      onCopy={handleCopy}
                      ipv4={ipData.ipv4}
                      ipv6={ipData.ipv6}
                    />

                  </div>

                  {/* RIGHT: LOCATION */}

                  <div className="min-w-0">

                    <div className="mb-4">

                      <h2 className="text-sm font-bold text-white">
                        Approximate IP Address Location
                      </h2>

                      <p className="mt-1 text-[10px] text-slate-500">
                        Geographic information based on your public IP
                      </p>

                    </div>

                    <LocationMap details={currentDetails} />

                  </div>

                </div>

              </div>

            )}

          </div>

        </section>

        {/* ==========================================
            FOOTER
        ========================================== */}

       <footer className="flex h-2 shrink-0 items-center justify-between pt-1 text-[10px] text-slate-400 mt-3">

          <span>NothiLipi.AI · What is my IP</span>

          <span>Secure Document Workspace</span>

        </footer>

      </div>

    </main>
  );
}
