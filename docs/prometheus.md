# Prometheus, Grafana, Netdata and Loki in Lastra

Open **Apps → Prometheus → Edit connections** to create or edit the local `prometheus.json` file. Lastra starts reading metrics after you add a source and open its view. A source URL can use HTTPS or HTTP on the same PC through a loopback address.

```json
{
  "version": 1,
  "intervalSeconds": 15,
  "sources": [
    {
      "id": "monitoring",
      "name": "Monitoring",
      "url": "http://127.0.0.1:9090",
      "dashboard": "http://127.0.0.1:9090/query",
      "metrics": [
        {
          "id": "up",
          "name": "Available instances",
          "host": "Lab",
          "service": "Example service",
          "query": "sum(up{job=\"example\"})"
        }
      ]
    }
  ]
}
```

Each metric has a display name, a host and service for grouping, and an optional `unit` such as `MiB` or `%`. Choose an instant PromQL query that returns a finite scalar or exactly one series. Up to four sources can provide four metrics each. Set `intervalSeconds` between 10 and 60 seconds. A cached value shows when Lastra last retrieved it. [Prometheus instant queries](https://prometheus.io/docs/prometheus/latest/querying/api/#instant-queries)

If the server requires a bearer credential, set a variable such as `LASTRA_PROMETHEUS_MONITOR_TOKEN` in the environment used to start Lastra. Add `"bearerEnv": "LASTRA_PROMETHEUS_MONITOR_TOKEN"` to that source in the configuration. Keep the credential in the environment and use the variable name in the file. Lastra sends it to the configured query endpoint and leaves it out of the deck view.

Save an optional `dashboard` URL to add **Open dashboard** to its source card. The link opens in the default browser after a tap.

## NAS and homelab

Use the following source inside `sources`. Adapt the metric names and labels to your exporters. Each host and service forms a group on the deck. Replace the sample queries with ones that select a single series for the indicated NAS.

```json
{
  "id": "storage",
  "name": "Homelab",
  "url": "https://metrics.example.org",
  "metrics": [
    { "id": "up", "host": "NAS", "service": "Files", "name": "Service", "display": "availability", "query": "up{job=\"files\"}" },
    { "id": "last", "host": "NAS", "service": "Backup", "name": "Last success", "display": "backup", "query": "backup_last_success_timestamp_seconds" },
    { "id": "free", "host": "NAS", "service": "Storage", "name": "Data", "display": "free-space", "query": "node_filesystem_avail_bytes{mountpoint=\"/data\"}" },
    { "id": "power", "host": "NAS", "service": "UPS", "name": "Supply", "display": "ups", "query": "ups_on_mains" }
  ]
}
```

Availability takes 1 for online or 0 for offline. Backup takes the last successful Unix timestamp in seconds or zero for no success. Free space takes bytes and displays GiB. UPS takes 1 for mains or 0 for battery. Missing data shows as unavailable. Use the default numeric display with a unit for values such as battery percentage or runtime.

## Additional providers

The existing file and bearer variable prefix apply to every provider. Omitting `provider` selects Prometheus. Add sources like these to the same array.

```json
[
  {
    "id": "grafana", "name": "Grafana", "provider": "grafana", "url": "https://grafana.example.org",
    "datasource": "my-prometheus-uid", "dashboard": "https://grafana.example.org/d/storage",
    "metrics": [{ "id": "count", "host": "NAS", "service": "Files", "name": "Instances", "query": "sum(up)" }]
  },
  {
    "id": "netdata", "name": "Netdata", "provider": "netdata", "url": "https://netdata.example.org",
    "metrics": [{ "id": "cpu", "host": "NAS", "service": "CPU", "name": "User", "unit": "%", "query": "system.cpu", "dimension": "user" }]
  },
  {
    "id": "errors", "name": "File service", "provider": "loki", "url": "https://loki.example.org",
    "dashboard": "https://grafana.example.org/d/files",
    "metrics": [{ "id": "files", "host": "NAS", "service": "Files", "name": "Errors", "query": "{app=\"smb\"}" }]
  }
]
```

- **Grafana** uses the [data source query endpoint](https://grafana.com/docs/grafana/latest/developer-resources/api-reference/http-api/api-legacy/data_source/) with a Prometheus data source UID and an instant PromQL expression. Select a single numeric field.
- **Netdata** uses a chart ID and one dimension. The [JSON response](https://learn.netdata.cloud/docs/developer-and-contributor-corner/rest-api/formatters/json-formatter) supplies an average over the last minute.
- **Loki** uses a stream selector and a required dashboard URL. Lastra requests the five newest matching messages in the last 15 minutes using [range queries](https://grafana.com/docs/loki/latest/reference/loki-http-api/). It searches for error, fatal, exception, panic and critical, ignoring case. Tapping the timestamp opens the configured dashboard with a 60-second window centred on that event. Configure the dashboard to show the same service and honour the Grafana time range.

Adding a Loki source opts into retrieving log lines while the view is open. Only timestamps appear by default. For non-sensitive logs you can set `"includeText": true` on that source to show excerpts up to 180 characters. The filter suppresses common credential markers but cannot identify every secret. No log file is written by Lastra.
