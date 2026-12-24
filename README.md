# traffic-log

Georgia 511 highway message signs that show travel times, saved every 15 minutes by the
`Log 511 travel times` GitHub Action on `main` (`scripts/log_511.py`). Not part of the site.

- `signs.json`: each sign that has shown a travel time (road, direction, location)
- `log/YYYY-MM.csv`: UTC time, sign id, the sign's messages
- `samples/YYYY-MM-DD.txt`: every distinct sign message seen that day

Source: Georgia DOT, 511GA (511ga.org).
